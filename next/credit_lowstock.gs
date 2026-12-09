/**
 * Hopsyard — ร่างโมดูลเสริม (DRAFT, ยังไม่ใช่ Production)
 * โมดูล: เครดิตเทอม B2B (7/15 วัน) + แจ้งเตือนสต็อกต่ำ
 * มาตรฐาน v33: 1 ลัง = 1 โหล = 12 ชิ้น ทุกรุ่น / ค่าส่งเย็น 100 บาท/ลัง
 * ห้ามวางทับ/แก้ รหัส.gs — ไฟล์นี้เป็นไฟล์แยก ใช้ชื่อฟังก์ชันลงท้าย _ ลดชน namespace
 * เปิดใช้จริงไม่ก่อน 16 ธ.ค. 2026 (ดู SETUP_CHECKLIST.md)
 */
var HY_NEXT = {
  PIECES_PER_CRATE: 12,
  COLD_SHIP_PER_CRATE: 100,
  CREDIT_TERMS: [7, 15],
  REMIND_BEFORE_DAYS: 2,          // เตือนล่วงหน้า N วันก่อนครบกำหนด
  DEFAULT_LOW_STOCK_CRATES: 5,    // เกณฑ์ default (ลัง) ถ้ารุ่นนั้นไม่ได้ตั้งเอง
  TZ: 'Asia/Bangkok',
  GO_LIVE: '2026-12-16',
  SHEET_ACCOUNTS: 'Credit_Accounts',
  SHEET_BILLS: 'Credit_Bills',
  SHEET_STOCK: 'Stock'
};

/* ---------- ยูทิลิตี้ ---------- */
function hyNextSheet_(name) {
  var sh = SpreadsheetApp.getActive().getSheetByName(name);
  if (!sh) throw new Error('ไม่พบแท็บ ' + name + ' — สร้างตาม SETUP_CHECKLIST.md');
  return sh;
}
function hyNextRows_(name) {            // อ่านเป็น array ของ object ตามหัวคอลัมน์
  var sh = hyNextSheet_(name), v = sh.getDataRange().getValues();
  var head = v.shift();
  return v.map(function (r, i) {
    var o = { _row: i + 2 };
    head.forEach(function (h, c) { o[h] = r[c]; });
    return o;
  });
}
function hyNextToday_() {
  var d = new Date();
  return new Date(Utilities.formatDate(d, HY_NEXT.TZ, 'yyyy-MM-dd') + 'T00:00:00+07:00');
}
function hyNextAddDays_(date, n) {
  var d = new Date(date.getTime()); d.setDate(d.getDate() + n); return d;
}
function hyNextFmt_(d) { return Utilities.formatDate(d, HY_NEXT.TZ, 'yyyy-MM-dd'); }

/* ---------- 1) เครดิตเทอม ---------- */
/** วันครบกำหนด = วันออกบิล + เทอม (7 หรือ 15 วัน) */
function calcDueDate_(issueDate, termDays) {
  termDays = Number(termDays);
  if (HY_NEXT.CREDIT_TERMS.indexOf(termDays) < 0)
    throw new Error('เทอมต้องเป็น 7 หรือ 15 วันเท่านั้น (ได้รับ ' + termDays + ')');
  return hyNextAddDays_(new Date(issueDate), termDays);
}

/** ยอดบิล = ราคาสินค้า + ค่าส่งเย็น (ถ้ามี) ต่อลัง — ลัง = 12 ชิ้น */
function calcBillAmount_(crates, pricePerCrate, coldShip) {
  return crates * pricePerCrate + (coldShip ? crates * HY_NEXT.COLD_SHIP_PER_CRATE : 0);
}

/** เรียกตอนออกบิลเครดิตใหม่ → เพิ่มแถวใน Credit_Bills พร้อมคำนวณ DueDate */
function createCreditBill_(orderId, customerId, crates, pricePerCrate, coldShip) {
  var acc = hyNextRows_(HY_NEXT.SHEET_ACCOUNTS).filter(function (a) {
    return String(a.CustomerId) === String(customerId) && a.Active === true;
  })[0];
  if (!acc) throw new Error('ลูกค้า ' + customerId + ' ไม่มีเครดิต/ปิดใช้งาน');
  var issue = hyNextToday_(), due = calcDueDate_(issue, acc.TermDays);
  var amount = calcBillAmount_(crates, pricePerCrate, coldShip);
  var billId = 'CB' + Utilities.formatDate(issue, HY_NEXT.TZ, 'yyMMdd') + '-' + orderId;
  hyNextSheet_(HY_NEXT.SHEET_BILLS).appendRow(
    [billId, orderId, customerId, hyNextFmt_(issue), acc.TermDays, hyNextFmt_(due), amount, false, '', 'OPEN', '']);
  return { billId: billId, due: hyNextFmt_(due), amount: amount };
}

/** รันรายวันด้วย Time trigger (08:00) — เตือนบิลใกล้ครบ/เกินกำหนด */
function dailyCreditCheck_() {
  var today = hyNextToday_(), sh = hyNextSheet_(HY_NEXT.SHEET_BILLS), msgs = [];
  hyNextRows_(HY_NEXT.SHEET_BILLS).forEach(function (b) {
    if (b.Paid === true || b.Status === 'PAID') return;
    var due = new Date(b.DueDate), diff = Math.round((due - today) / 86400000), st = null;
    if (diff < 0) st = 'OVERDUE';
    else if (diff <= HY_NEXT.REMIND_BEFORE_DAYS) st = 'DUE_SOON';
    if (!st) return;
    if (b.LastReminded && hyNextFmt_(new Date(b.LastReminded)) === hyNextFmt_(today)) return; // กันเตือนซ้ำวันเดียวกัน
    msgs.push((st === 'OVERDUE' ? '🔴 เกินกำหนด ' + (-diff) + ' วัน' : '🟡 ครบใน ' + diff + ' วัน') +
      ' | บิล ' + b.BillId + ' | ลูกค้า ' + b.CustomerId + ' | ' + b.Amount + ' บาท | due ' + hyNextFmt_(due));
    sh.getRange(b._row, 10).setValue(st);
    sh.getRange(b._row, 11).setValue(hyNextFmt_(today));
  });
  if (msgs.length) notifyAdmin_('📒 เครดิตเทอม B2B\n' + msgs.join('\n'));
  return msgs.length;
}

/* ---------- 2) Low Stock Alert ---------- */
function piecesToCrates_(pieces) {
  return { crates: Math.floor(pieces / HY_NEXT.PIECES_PER_CRATE), loose: pieces % HY_NEXT.PIECES_PER_CRATE };
}

/** Stock: Model | Name | OnHandPieces | LowStockCrates | LastAlerted — สต็อกเก็บเป็น "ชิ้น" เสมอ */
function lowStockCheck_() {
  var sh = hyNextSheet_(HY_NEXT.SHEET_STOCK), today = hyNextFmt_(hyNextToday_()), msgs = [];
  hyNextRows_(HY_NEXT.SHEET_STOCK).forEach(function (s) {
    var limit = Number(s.LowStockCrates) || HY_NEXT.DEFAULT_LOW_STOCK_CRATES;
    var pcs = Number(s.OnHandPieces) || 0;
    if (pcs >= limit * HY_NEXT.PIECES_PER_CRATE) return;
    if (s.LastAlerted && hyNextFmt_(new Date(s.LastAlerted)) === today) return;
    var c = piecesToCrates_(pcs);
    msgs.push('⚠️ ' + s.Model + ' ' + (s.Name || '') + ' เหลือ ' + c.crates + ' ลัง ' + c.loose +
      ' ชิ้น (' + pcs + ' ชิ้น) < เกณฑ์ ' + limit + ' ลัง');
    sh.getRange(s._row, 5).setValue(today);
  });
  if (msgs.length) notifyAdmin_('📦 สต็อกต่ำ\n' + msgs.join('\n'));
  return msgs.length;
}

/** เรียกหลังตัดสต็อกจากออเดอร์ (ถ้าต้องการเช็กทันที) */
function onStockChanged_() { return lowStockCheck_(); }

/* ---------- แจ้งแอดมิน (LINE Messaging API push) ---------- */
function notifyAdmin_(text) {
  var p = PropertiesService.getScriptProperties();
  var token = p.getProperty('LINE_CHANNEL_TOKEN'), to = p.getProperty('ADMIN_LINE_USER_ID');
  if (!token || !to) { Logger.log('[notifyAdmin_ DRY-RUN] ' + text); return false; }
  var res = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + token },
    payload: JSON.stringify({ to: to, messages: [{ type: 'text', text: text.slice(0, 4900) }] })
  });
  return res.getResponseCode() === 200;
}

/** ติดตั้ง trigger รายวัน — รันมือครั้งเดียว "หลัง" 16 ธ.ค. 2026 เท่านั้น */
function installDailyTriggers_() {
  if (hyNextFmt_(hyNextToday_()) < HY_NEXT.GO_LIVE)
    throw new Error('ยังไม่ถึงวันเปิดใช้ (' + HY_NEXT.GO_LIVE + ')');
  ['dailyCreditCheck_', 'lowStockCheck_'].forEach(function (fn) {
    ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === fn) ScriptApp.deleteTrigger(t); });
    ScriptApp.newTrigger(fn).timeBased().everyDays(1).atHour(8).inTimezone(HY_NEXT.TZ).create();
  });
}
