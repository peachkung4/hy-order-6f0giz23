/**
 * Hopsyard — ร่างโมดูลเสริม (DRAFT, ยังไม่ใช่ Production)
 * โมดูล: เครดิตเทอม B2B (7/15 วัน) + แจ้งเตือนสต็อกต่ำ
 * มาตรฐาน v33: 1 ลัง = 1 โหล = 12 ชิ้น ทุกรุ่น / ค่าส่งเย็น 100 บาท/ลัง
 * ห้ามวางทับ/แก้ รหัส.gs / V124.gs — ไฟล์นี้เป็นไฟล์แยก ใช้ชื่อฟังก์ชันลงท้าย _ ลดชน namespace
 * เปิดใช้จริงไม่ก่อน 16 ธ.ค. 2026 เวลา 09:00 น. (ดู SETUP_CHECKLIST.md)
 *
 * สต็อก: "ไม่สร้างแท็บ Stock ใหม่" — ดึงยอดคงเหลือจากแท็บสินค้า/สต็อกหลักที่มีอยู่แล้วของ Hopsyard
 *   ตั้งชื่อแท็บและหัวคอลัมน์ใน HY_NEXT.STOCK_SHEET / STOCK_COLS ให้ตรงกับชีตจริง (ตอนนี้เป็นค่าสมมติ)
 *   ยอดคงเหลือต้องเป็น "ชิ้น" — ถ้าแท็บจริงเก็บเป็นลัง ให้แก้ STOCK_UNIT เป็น 'crate' (คูณ 12 ให้อัตโนมัติ)
 * ตัวแทนขาย: บิลเครดิต B2B ผูกรหัส 001–009 จากแท็บ Sales_Reps (ตรวจตอนออกบิล)
 */
var HY_NEXT = {
  PIECES_PER_CRATE: 12,
  COLD_SHIP_PER_CRATE: 100,
  CREDIT_TERMS: [7, 15],
  REMIND_BEFORE_DAYS: 2,          // เตือนล่วงหน้า N วันก่อนครบกำหนด
  DEFAULT_LOW_STOCK_CRATES: 5,    // เกณฑ์ default (ลัง) ถ้ารุ่นนั้นไม่ได้ตั้งเอง
  TZ: 'Asia/Bangkok',
  GO_LIVE: '2026-12-16T09:00:00+07:00',   // ห้ามติดตั้ง trigger ก่อนเวลานี้
  SHEET_ACCOUNTS: 'Credit_Accounts',
  SHEET_BILLS: 'Credit_Bills',
  SHEET_REPS: 'Sales_Reps',               // ต้องมีหัวคอลัมน์ RepId (001–009) — ตรวจกับชีตจริง
  REP_ID_COL: 'RepId',
  // แท็บสต็อกหลักที่มีอยู่แล้ว (ค่าสมมติ — แก้ให้ตรงชีตจริง)
  STOCK_SHEET: 'Stock',
  STOCK_UNIT: 'piece',                    // 'piece' | 'crate'
  STOCK_COLS: { model: 'Model', name: 'Name', onHand: 'OnHand', lowCrates: 'LowStockCrates' }
  // LowStockCrates เป็นคอลัมน์ทางเลือก — ถ้าไม่มีในแท็บจริง ใช้ DEFAULT_LOW_STOCK_CRATES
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

/** รหัสตัวแทนขายต้องอยู่ในช่วง 001–009 และมีอยู่จริงในแท็บ Sales_Reps */
function validateRepId_(repId) {
  var id = String(repId == null ? '' : repId).trim();
  if (!/^00[1-9]$/.test(id)) throw new Error('RepId ต้องเป็น 001–009 (ได้รับ "' + id + '")');
  var found = hyNextRows_(HY_NEXT.SHEET_REPS).some(function (r) { return String(r[HY_NEXT.REP_ID_COL]).trim() === id; });
  if (!found) throw new Error('ไม่พบ RepId ' + id + ' ในแท็บ ' + HY_NEXT.SHEET_REPS);
  return id;
}

/** เรียกตอนออกบิลเครดิตใหม่ → เพิ่มแถวใน Credit_Bills พร้อมคำนวณ DueDate */
function createCreditBill_(orderId, customerId, crates, pricePerCrate, coldShip) {
  var acc = hyNextRows_(HY_NEXT.SHEET_ACCOUNTS).filter(function (a) {
    return String(a.CustomerId) === String(customerId) && a.Active === true;
  })[0];
  if (!acc) throw new Error('ลูกค้า ' + customerId + ' ไม่มีเครดิต/ปิดใช้งาน');
  var repId = validateRepId_(acc.RepId);   // ผูกบิลกับตัวแทนขาย 001–009
  var issue = hyNextToday_(), due = calcDueDate_(issue, acc.TermDays);
  var amount = calcBillAmount_(crates, pricePerCrate, coldShip);
  var billId = 'CB' + Utilities.formatDate(issue, HY_NEXT.TZ, 'yyMMdd') + '-' + orderId;
  hyNextSheet_(HY_NEXT.SHEET_BILLS).appendRow(
    [billId, orderId, customerId, hyNextFmt_(issue), acc.TermDays, hyNextFmt_(due), amount, false, '', 'OPEN', '', repId]);
  return { billId: billId, due: hyNextFmt_(due), amount: amount, repId: repId };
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
      ' | บิล ' + b.BillId + ' | ลูกค้า ' + b.CustomerId + ' | ตัวแทน ' + (b.RepId || '-') + ' | ' + b.Amount + ' บาท | due ' + hyNextFmt_(due));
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

/** อ่านแท็บสต็อกหลักตาม STOCK_COLS (ไม่แก้ชีต) — คืนยอดเป็น "ชิ้น" เสมอ */
function readMainStock_() {
  var C = HY_NEXT.STOCK_COLS;
  return hyNextRows_(HY_NEXT.STOCK_SHEET).filter(function (r) { return r[C.model] !== '' && r[C.model] != null; })
    .map(function (r) {
      var n = Number(r[C.onHand]) || 0;
      return { model: r[C.model], name: r[C.name] || '', pieces: HY_NEXT.STOCK_UNIT === 'crate' ? n * HY_NEXT.PIECES_PER_CRATE : n,
               lowCrates: Number(r[C.lowCrates]) || HY_NEXT.DEFAULT_LOW_STOCK_CRATES };
    });
}

/** เช็กสต็อกต่ำ; กันเตือนซ้ำรายวันด้วย ScriptProperties (ไม่ต้องเพิ่มคอลัมน์ในแท็บหลัก) */
function lowStockCheck_() {
  var props = PropertiesService.getScriptProperties(), today = hyNextFmt_(hyNextToday_()), msgs = [];
  readMainStock_().forEach(function (s) {
    if (s.pieces >= s.lowCrates * HY_NEXT.PIECES_PER_CRATE) return;
    var key = 'LOWSTOCK_ALERTED_' + s.model;
    if (props.getProperty(key) === today) return;
    var c = piecesToCrates_(s.pieces);
    msgs.push('⚠️ ' + s.model + ' ' + s.name + ' เหลือ ' + c.crates + ' ลัง ' + c.loose +
      ' ชิ้น (' + s.pieces + ' ชิ้น) < เกณฑ์ ' + s.lowCrates + ' ลัง');
    props.setProperty(key, today);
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

/** ติดตั้ง trigger รายวัน — รันมือครั้งเดียว ตั้งแต่ 16 ธ.ค. 2026 09:00 น. เป็นต้นไป */
function installDailyTriggers_() {
  if (Date.now() < new Date(HY_NEXT.GO_LIVE).getTime())
    throw new Error('ยังไม่ถึงเวลาเปิดใช้ (' + HY_NEXT.GO_LIVE + ')');
  ['dailyCreditCheck_', 'lowStockCheck_'].forEach(function (fn) {
    ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === fn) ScriptApp.deleteTrigger(t); });
    ScriptApp.newTrigger(fn).timeBased().everyDays(1).atHour(8).inTimezone(HY_NEXT.TZ).create();
  });
}
