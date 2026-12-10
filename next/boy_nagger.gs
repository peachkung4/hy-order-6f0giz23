/**
 * Hopsyard — ร่างระบบตามงานบอย รหัส 002 (DRAFT, ยังไม่ใช่ Production)
 * ไฟล์แยก: ห้ามวางทับ/แก้ รหัส.gs / V124.gs / Grok.gs — ทุกชื่อใช้ prefix BOY_NEXT / boy...  ลงท้าย _
 * เปิดใช้จริงไม่ก่อน 16 ธ.ค. 2026 เวลา 09:00 น. (ดู SETUP_CHECKLIST.md)
 *
 * คำสั่งแอดมิน:
 *   #อ้อนบอย [รายละเอียด]     -> Level 1 โหมดออดอ้อน
 *   #ตามบอย [รายละเอียด]      -> Level 2 โหมดเริ่มตึง
 *   #ตามบอยด่วน [รายละเอียด]  -> Level 3 โหมดยื่นเส้นตาย
 * ตรวจอัตโนมัติ (boyNaggerCheck_ รายชั่วโมง): รายการของ RepId 002 ที่ยังไม่ปิด และ ข้อมูลไม่ครบ/อยู่ในสถานะรอ
 *   ค้าง > 4 ชม. = L1, > 12 ชม. = L2, > 24 ชม. = L3 (แต่ละระดับส่งครั้งเดียวต่อรายการ — เก็บใน ScriptProperties)
 *
 * ค่าสมมติที่ต้องเทียบกับชีตจริง: SHEET_ORDERS / COLS / REQUIRED_FIELDS / CLOSED_STATUSES / WAITING_STATUSES
 * ไม่พึ่งไฟล์อื่น: ถ้ามี isGrokPaused_ / pauseGrok_ (grok_pause.gs) จะใช้ ถ้าไม่มีก็ข้าม
 */
var BOY_NEXT = {
  REP_ID: '002',
  TZ: 'Asia/Bangkok',
  GO_LIVE: '2026-12-16T09:00:00+07:00',
  LEVEL_HOURS: { 1: 4, 2: 12, 3: 24 },       // ค้างเกินกี่ชั่วโมงจึงส่งระดับนั้น
  QUIET_START_HOUR: 21,                       // ไม่ส่งอัตโนมัติ 21:00–08:00 (ค้างไว้ส่งตอนเช้า)
  QUIET_END_HOUR: 8,
  MAX_ITEMS_PER_MSG: 10,
  // false (ค่าเริ่มต้น) = ไม่ยิง Grok: สุ่มข้อความจากชุดตัวอย่างตามระดับ แล้วแทรกบิล/รายละเอียด — ประหยัดโทเคน/โควตา Grok หลัก
  // true = ให้ Grok เขียนข้อความ (มีตรวจคำต้องห้าม + สำรอง)
  USE_GROK_FOR_NAGGER: false,

  // --- แหล่งข้อมูลรายการ/บิล (ค่าสมมติ — แก้ให้ตรงชีตจริง) ---
  SHEET_ORDERS: 'Orders',
  COLS: { id: 'OrderId', createdAt: 'Timestamp', repId: 'RepId', status: 'Status' },
  REQUIRED_FIELDS: { SlipUrl: 'สลิป', Address: 'ที่อยู่ลูกค้า' },   // หัวคอลัมน์ -> ชื่อที่ใช้เรียกในข้อความ
  CLOSED_STATUSES: ['DONE', 'COMPLETED', 'PAID', 'CANCELLED', 'เสร็จสิ้น', 'ยกเลิก'],
  WAITING_STATUSES: ['PENDING', 'WAITING', 'WAITING_BOY', 'รอข้อมูล'],

  // --- Script Properties ---
  STATE_PROP: 'BOY_NAG_STATE',                // JSON {itemId: {"1": ts, "2": ts, "3": ts}} — กันเตือนซ้ำ
  TARGET_PROP: 'BOY_TARGET_ID',               // LINE userId/groupId ที่รับข้อความตามบอย (ไม่ตั้ง = dry-run แค่ log)
  TOKEN_PROP: 'LINE_CHANNEL_TOKEN',
  GROK_KEY_PROP: 'GROK_API_KEY',              // ค่าสมมติ — ถ้า Grok.gs เดิมเก็บคีย์ชื่ออื่น ให้แก้ หรือกำหนด CALL_GROK
  GROK_MODEL_PROP: 'GROK_MODEL',
  GROK_MODEL_DEFAULT: 'grok-4',
  GROK_URL: 'https://api.x.ai/v1/chat/completions',
  // ถ้าอยากใช้ฟังก์ชันเรียก Grok เดิมใน Grok.gs: BOY_NEXT.CALL_GROK = function (system, user) { return {code, body, text}; }
  CALL_GROK: null,

  CMD: { 1: '#อ้อนบอย', 2: '#ตามบอย', 3: '#ตามบอยด่วน' },
  BANNED_WORDS: ['กรุณา', 'รบกวน', 'เรียนแจ้ง', 'ขออนุญาต']
};

/* ---------- ตัวอย่างบทสนทนาจริง (Few-Shot) ---------- */
var BOY_EXAMPLES = {
  1: [
    'บอยย วันนี้เหนื่อยไหมเอ่ย ว่างแล้วส่งสลิปกับที่อยู่ลูกค้าบิลนี้ให้เค้าหน่อยนะ รอลงระบบให้อยู่จ้า',
    'ที่รัก ถึงไหนแล้วคะ เคลียร์งานเสร็จหรือยัง อย่าลืมอัปเดตยอดส่งของรอบนี้ให้หน่อยนะ รออยู่จ้า',
    'บอยย ลูกค้าทักมาถามหาของแล้วนะ ว่างแล้วรีบส่งรายละเอียดให้เค้าหน่อย เดี๋ยวลูกค้าเปลี่ยนใจนะเออ'
  ],
  2: [
    'ฮัลโหลบอย ตอนนี้อยู่ไหน ทำอะไรอยู่ กี่โมงแล้วดูนาฬิกาหรือยัง เอกสารตรงนี้อยู่ไหน ตกลงลูกค้าชื่ออะไร ส่งกี่ลัง รีบไปหามาเดี๋ยวนี้เลย',
    'ส่งข้อมูลมาแบบนี้งงไปหมดแล้วนะบอย ตกลงจะเอาตัวไหน กี่ลัง ส่งที่ไหน ไปเช็กมาให้ครบแล้วพิมพ์มาใหม่เดี๋ยวนี้',
    'ทำไมรอบนี้นานแบบนี้บอย ลูกค้ารอจนจะลืมแล้วมั้ง เมื่อไหร่จะได้ของ รีบไปตามมาอัปเดตด่วนๆ เลย'
  ],
  3: [
    'เมื่อชั่วโมงที่แล้วก็พูดแบบนี้ ถ้าอีก 20 นาทีสลิปกับที่อยู่ยังไม่เข้ากลุ่ม เดี๋ยวส่งเรื่องให้พี่พีทจัดการแล้วนะ รีบเคลียร์เดี๋ยวนี้',
    'ถามรอบที่สามแล้วนะบอย กี่โมงแล้วดูเวลาด้วย ถ้าบ่ายสามนี้เอกสารยังไม่มา คืนนี้ไม่ต้องพักผ่อนนะบอกก่อน รีบจัดการให้จบเดี๋ยวนี้เลย'
  ]
};

var BOY_LEVEL_RULES = {
  1: 'ระดับ 1 โหมดออดอ้อน: ทักรอบแรก/ข้อมูลขาดเล็กน้อย น้ำเสียงอ้อนๆ ห่วงใย แทนตัวเองว่า "เค้า" เรียกเขาว่า "บอย" หรือ "เธอ" ลงท้ายอ่อนๆ เช่น จ้า นะ',
  2: 'ระดับ 2 โหมดเริ่มตึง: ถามซ้ำ/ข้อมูลไม่ครบ ถามตรง ห้วน ไล่เป็นข้อๆ กดดันเบาๆ ห้ามอ้อน ห้ามใช้ "เค้า" ห้ามลงท้าย จ้า/จ๊ะ/นะคะ เรียกเขาว่า "บอย" หรือ "เธอ"',
  3: 'ระดับ 3 โหมดยื่นเส้นตาย: ค้างนาน/ต้องปิดยอด สั้น ห้วน กดดันหนัก ระบุเส้นตายและผลที่จะตามมา ห้ามอ้อน ห้ามใช้ "เค้า" ห้ามลงท้าย จ้า/จ๊ะ/นะคะ เรียกเขาว่า "บอย" หรือ "เธอ"'
};

/** System Prompt: กติกาโทน + ตัวอย่างบทสนทนาจริงของระดับนั้น (ฝังตัวอย่างเฉพาะระดับที่ใช้ กันโทนปนกัน) */
function boySystemPrompt_(level) {
  var ex = BOY_EXAMPLES[level].map(function (s, i) { return (i + 1) + '. ' + s; }).join('\n');
  return [
    'คุณเขียนข้อความตามงานใน LINE ถึง "บอย" ตัวแทนขายรหัส ' + BOY_NEXT.REP_ID + ' ของร้านเบียร์ Hopsyard',
    'โทนต้องเหมือน "เมียตามผัวกลับบ้าน": พูดตรง คุ้นเคย เป็นกันเอง ไม่ใช่ภาษาราชการ/บริษัท',
    '',
    'กติกาเด็ดขาด:',
    '- ห้ามใช้คำว่า ' + BOY_NEXT.BANNED_WORDS.map(function (w) { return '"' + w + '"'; }).join(', ') + ' และสำนวนทางการทุกแบบ',
    '- เรียกเขาว่า "บอย" หรือ "เธอ" เท่านั้น',
    '- ตอบเป็นข้อความเดียวพร้อมส่ง 1–3 ประโยค ไม่ใส่หัวข้อ ไม่ใส่เครื่องหมายคำพูดครอบ ไม่อธิบายเพิ่ม',
    '- ใช้เฉพาะข้อเท็จจริงที่ได้รับในรายละเอียดงาน ห้ามแต่งเลขบิล ชื่อลูกค้า ยอดเงิน หรือชื่อคนอื่นที่ไม่มีในรายละเอียด/ตัวอย่าง',
    '- ถ้าไม่มีรายละเอียด ให้ตามงานค้างโดยรวม',
    '',
    BOY_LEVEL_RULES[level],
    '',
    'ตัวอย่างบทสนทนาจริงของระดับนี้ (จับโทนและความยาว ห้ามลอกประโยคเดิมทั้งดุ้น):',
    ex
  ].join('\n');
}

/* ---------- เรียก Grok ---------- */
function boyGrokDefault_(system, user) {
  var p = PropertiesService.getScriptProperties();
  var key = p.getProperty(BOY_NEXT.GROK_KEY_PROP);
  if (!key) throw new Error('ไม่พบ Script Property ' + BOY_NEXT.GROK_KEY_PROP);
  var res = UrlFetchApp.fetch(BOY_NEXT.GROK_URL, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + key },
    payload: JSON.stringify({
      model: p.getProperty(BOY_NEXT.GROK_MODEL_PROP) || BOY_NEXT.GROK_MODEL_DEFAULT,
      temperature: 0.8, max_tokens: 300,
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }]
    })
  });
  var code = res.getResponseCode(), body = res.getContentText(), text = '';
  if (code === 200) {
    try { text = JSON.parse(body).choices[0].message.content || ''; } catch (e) { text = ''; }
  }
  return { code: code, body: body, text: String(text).trim() };
}
function boyCallGrok_(system, user) {
  return (typeof BOY_NEXT.CALL_GROK === 'function' ? BOY_NEXT.CALL_GROK : boyGrokDefault_)(system, user);
}

/** ตรวจข้อความที่ Grok เขียน — คืนรายการข้อผิดพลาด (ว่าง = ผ่าน) */
function boyViolations_(text, level) {
  var t = String(text || ''), v = [];
  if (!t.trim()) return ['ว่าง'];
  BOY_NEXT.BANNED_WORDS.forEach(function (w) { if (t.indexOf(w) >= 0) v.push('มีคำต้องห้าม "' + w + '"'); });
  if (t.length > 400) v.push('ยาวเกิน 400 ตัวอักษร');
  if (level >= 2 && t.indexOf('เค้า') >= 0) v.push('ระดับ ' + level + ' ห้ามใช้ "เค้า"');
  return v;
}

/** ข้อความจากชุดตัวอย่างจริง: สุ่มตามระดับ แล้วแทรกชื่อบิล/รายละเอียดต่อท้าย — ใช้เมื่อปิด Grok หรือ Grok ใช้ไม่ได้ */
function boyFallback_(level, detail) {
  var list = BOY_EXAMPLES[level], base = list[Math.floor(Math.random() * list.length)];
  return detail ? base + '\n📌 ' + detail : base;
}

/** สร้างข้อความตามระดับ: เรียก Grok → ตรวจ → ลองใหม่ 1 ครั้งพร้อมบอกข้อผิดพลาด → ไม่ผ่านใช้ข้อความสำรอง */
function boyGenerateMessage_(level, detail) {
  if (!BOY_NEXT.USE_GROK_FOR_NAGGER) return boyFallback_(level, detail);   // ไม่ยิง Grok
  var system = boySystemPrompt_(level);
  var user = 'รายละเอียดงานที่ต้องตาม: ' + (detail ? detail : '(ไม่มี — ตามงานค้างโดยรวม)') + '\nเขียนข้อความตามระดับ ' + level + ' ได้เลย';
  try {
    if (typeof isGrokPaused_ === 'function' && isGrokPaused_()) return boyFallback_(level, detail);
    for (var attempt = 0; attempt < 2; attempt++) {
      var r = boyCallGrok_(system, user);
      if (r && (r.code === 429 || /quota|rate.?limit|exceeded|insufficient/i.test(String(r.body || '')) && r.code !== 200)) {
        if (typeof pauseGrok_ === 'function') pauseGrok_();
        return boyFallback_(level, detail);
      }
      var bad = boyViolations_(r && r.text, level);
      if (!bad.length) return r.text;
      user += '\n\nรอบก่อนใช้ไม่ได้เพราะ: ' + bad.join(', ') + ' — เขียนใหม่ให้ถูกกติกา';
    }
  } catch (e) {
    Logger.log('[boyGenerateMessage_] ' + e);
  }
  return boyFallback_(level, detail);
}

/* ---------- ส่ง LINE ---------- */
/** คืน true เฉพาะส่งสำเร็จจริง; ไม่มี token/ปลายทาง = dry-run (log อย่างเดียว) คืน false */
function boyPush_(text) {
  var p = PropertiesService.getScriptProperties();
  var token = p.getProperty(BOY_NEXT.TOKEN_PROP), to = p.getProperty(BOY_NEXT.TARGET_PROP);
  if (!token || !to) { Logger.log('[boy DRY-RUN] ' + text); return false; }
  var res = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + token },
    payload: JSON.stringify({ to: to, messages: [{ type: 'text', text: String(text).slice(0, 4900) }] })
  });
  return res.getResponseCode() === 200;
}

/* ---------- คำสั่งแอดมิน ---------- */
/** คืน {level, detail} ถ้าเป็นคำสั่ง ไม่ใช่คืน null — เช็กคำสั่งยาวสุดก่อน (#ตามบอยด่วน ก่อน #ตามบอย) */
function boyParseCommand_(text) {
  var t = String(text || '').trim();
  var order = [3, 2, 1];
  for (var i = 0; i < order.length; i++) {
    var cmd = BOY_NEXT.CMD[order[i]];
    if (t === cmd) return { level: order[i], detail: '' };
    if (t.indexOf(cmd) === 0 && /\s/.test(t.charAt(cmd.length))) return { level: order[i], detail: t.slice(cmd.length).trim() };
  }
  return null;
}

/** คืน string ถ้าเป็นคำสั่ง, null ถ้าไม่ใช่ (ให้ flow เดิมทำต่อ) — isAdmin ใช้ตัวเช็กเดิมใน V124.gs */
function handleBoyAdminCommand_(text, isAdmin) {
  var c = boyParseCommand_(text);
  if (!c) return null;
  if (!isAdmin) return 'คำสั่งนี้ใช้ได้เฉพาะแอดมิน';
  var msg = boyGenerateMessage_(c.level, c.detail);
  var sent = boyPush_(msg);
  return (sent ? 'ส่งให้บอยแล้ว ✅ (Level ' + c.level + ')\n' : 'ยังไม่ได้ส่ง (ไม่ได้ตั้ง ' + BOY_NEXT.TARGET_PROP + ' / token) — ร่างข้อความ Level ' + c.level + ':\n') + msg;
}

/* ---------- ตรวจอัตโนมัติ ---------- */
function boyRows_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(BOY_NEXT.SHEET_ORDERS);
  if (!sh) throw new Error('ไม่พบแท็บ ' + BOY_NEXT.SHEET_ORDERS + ' — แก้ BOY_NEXT.SHEET_ORDERS ให้ตรงชีตจริง');
  var v = sh.getDataRange().getValues(), head = v.shift();
  return v.map(function (r, i) { var o = { _row: i + 2 }; head.forEach(function (h, c) { o[h] = r[c]; }); return o; });
}
function boyIsBlank_(x) { return x === '' || x == null || (typeof x === 'string' && !x.trim()); }

/** รายการของรหัส 002 ที่ยังต้องตาม: ยังไม่ปิด และ (ขาดข้อมูลที่จำเป็น หรืออยู่สถานะรอ) พร้อมอายุเป็นชั่วโมง */
function boyPendingItems_(now) {
  var C = BOY_NEXT.COLS, out = [];
  boyRows_().forEach(function (r) {
    if (String(r[C.repId]).trim() !== BOY_NEXT.REP_ID) return;
    var id = String(r[C.id] == null ? '' : r[C.id]).trim();
    if (!id) return;
    var status = String(r[C.status] == null ? '' : r[C.status]).trim().toUpperCase();
    if (BOY_NEXT.CLOSED_STATUSES.some(function (s) { return s.toUpperCase() === status; })) return;
    var missing = Object.keys(BOY_NEXT.REQUIRED_FIELDS).filter(function (h) { return boyIsBlank_(r[h]); })
      .map(function (h) { return BOY_NEXT.REQUIRED_FIELDS[h]; });
    var waiting = BOY_NEXT.WAITING_STATUSES.some(function (s) { return s.toUpperCase() === status; });
    if (!missing.length && !waiting) return;
    var created = new Date(r[C.createdAt]);
    if (isNaN(created.getTime())) return;
    out.push({ id: id, missing: missing, hours: (now - created.getTime()) / 3600000 });
  });
  return out;
}

function boyDueLevel_(hours) {
  var lv = 0;
  [1, 2, 3].forEach(function (l) { if (hours >= BOY_NEXT.LEVEL_HOURS[l]) lv = l; });
  return lv;
}
function boyLoadState_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty(BOY_NEXT.STATE_PROP) || '{}') || {}; }
  catch (e) { return {}; }
}
function boySaveState_(s) { PropertiesService.getScriptProperties().setProperty(BOY_NEXT.STATE_PROP, JSON.stringify(s)); }
function boyInQuietHours_(now) {
  var h = Number(Utilities.formatDate(new Date(now), BOY_NEXT.TZ, 'H'));
  return h >= BOY_NEXT.QUIET_START_HOUR || h < BOY_NEXT.QUIET_END_HOUR;
}
function boyItemLine_(it) {
  return 'บิล ' + it.id + (it.missing.length ? ' ขาด' + it.missing.join('/') : ' ยังรอข้อมูล') + ' ค้าง ' + Math.floor(it.hours) + ' ชม.';
}

/** รายชั่วโมงด้วย Time trigger — แต่ละรายการต่อระดับส่งครั้งเดียว; ส่งสำเร็จแล้วค่อยบันทึกประวัติ */
function boyNaggerCheck_() {
  var now = Date.now();
  if (boyInQuietHours_(now)) return 0;
  var items = boyPendingItems_(now), state = boyLoadState_(), next = {}, byLevel = { 1: [], 2: [], 3: [] };
  items.forEach(function (it) {
    var hist = state[it.id] || {};
    next[it.id] = hist;                                   // เก็บเฉพาะรายการที่ยังค้าง (ปิดแล้วหายจาก state เอง)
    var lv = boyDueLevel_(it.hours);
    if (lv && !hist[String(lv)]) byLevel[lv].push(it);    // ส่งเฉพาะระดับสูงสุดที่ถึงเวลา และยังไม่เคยส่ง
  });
  var sentCount = 0;
  [3, 2, 1].forEach(function (lv) {
    var list = byLevel[lv];
    if (!list.length) return;
    var shown = list.slice(0, BOY_NEXT.MAX_ITEMS_PER_MSG);
    var detail = shown.map(boyItemLine_).join('; ') + (list.length > shown.length ? ' และอีก ' + (list.length - shown.length) + ' รายการ' : '');
    if (boyPush_(boyGenerateMessage_(lv, detail))) {
      list.forEach(function (it) {
        for (var l = 1; l <= lv; l++) next[it.id][String(l)] = now;   // กันระดับต่ำกว่าถูกส่งย้อนหลัง
      });
      sentCount += list.length;
    }
  });
  boySaveState_(next);
  return sentCount;
}

/** ติดตั้ง trigger รายชั่วโมง — รันมือครั้งเดียว ตั้งแต่ 16 ธ.ค. 2026 09:00 น. เป็นต้นไป */
function installBoyNaggerTrigger_() {
  if (Date.now() < new Date(BOY_NEXT.GO_LIVE).getTime())
    throw new Error('ยังไม่ถึงเวลาเปิดใช้ (' + BOY_NEXT.GO_LIVE + ')');
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'boyNaggerCheck_') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('boyNaggerCheck_').timeBased().everyHours(1).create();
}
