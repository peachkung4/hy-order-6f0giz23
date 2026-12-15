/**
 * Hopsyard — ร่างระบบเรียนรู้จากแชตลูกค้า & แอดมิน (DRAFT, ยังไม่ใช่ Production)
 * ไฟล์แยก: ห้ามวางทับ/แก้ รหัส.gs / V124.gs / Grok.gs — ทุกชื่อใช้ prefix LEARN_NEXT / learn... / kb... ลงท้าย _
 * เปิดใช้จริงไม่ก่อน 16 ธ.ค. 2026 เวลา 09:00 น. (ดู SETUP_CHECKLIST.md)
 *
 * ขั้นตอน: เก็บคู่ [ลูกค้า → แอดมินตอบ] ลงแท็บ Chat_Learning_Queue (PENDING)
 *   → ทุกวัน Grok กลั่นเป็น Q&A สั้น แจ้งแอดมินพร้อมเลขแถว
 *   → แอดมินสั่ง #จำ [แถว] (เพิ่มเข้า Knowledge_Base, APPROVED) หรือ #ลบทิ้ง [แถว] (IGNORED)
 * ไม่มีอะไรเข้า Knowledge_Base เองโดยไม่ผ่าน #จำ
 *
 * Knowledge_Base: ตรวจหัวคอลัมน์ตอนรันเพื่อหาคอลัมน์ ID / คำถาม-คีย์เวิร์ด / คำตอบ / Active — ถ้าหาคอลัมน์
 *   คำถามหรือคำตอบไม่เจอ จะ "หยุดและไม่เขียน" (ไม่เดา) → แก้ LEARN_NEXT.KB_COLS ให้ตรงชีตจริง
 *   รันฟังก์ชัน kbSchemaReport_() ดูผลการจับคู่ก่อนใช้จริง
 */
var LEARN_NEXT = {
  TZ: 'Asia/Bangkok',
  GO_LIVE: '2026-12-16T09:00:00+07:00',
  QUEUE_SHEET: 'Chat_Learning_Queue',
  QUEUE_HEAD: ['Timestamp', 'UserId', 'CustomerMsg', 'AdminReply', 'DistilledQ', 'DistilledA', 'Status'],
  KB_SHEET: 'Knowledge_Base',
  // ตั้งชื่อหัวคอลัมน์เองเมื่อจับคู่อัตโนมัติไม่ได้ เช่น { id: 'รหัส', question: ['Keywords'], answer: 'Answer', active: 'Active' }
  KB_COLS: {},
  // รูปแบบคอลัมน์คำถามของ Knowledge_Base: 'KEYWORDS' = คำสำคัญสั้นๆ คั่น , (ให้ฟังก์ชันค้นหาเดิมของ Grok.gs จับคู่ได้) | 'SENTENCE' = ประโยคคำถามเต็ม
  KB_QUESTION_MODE: 'KEYWORDS',
  MAX_KEYWORDS: 8,
  MAX_KEYWORD_LEN: 25,
  KB_ALIASES: {   // เทียบแบบตัวพิมพ์เล็ก ตัดช่องว่าง/ขีด/ขีดล่าง
    id: ['id', 'kbid', 'no', 'code', 'รหัส', 'รหัสแถว', 'รหัสหมวดหมู่', 'รหัสคำถาม'],
    question: ['question', 'q', 'keywords', 'keyword', 'คำถาม', 'คีย์เวิร์ด', 'คำค้น'],
    answer: ['answer', 'a', 'คำตอบ'],
    active: ['active', 'enabled', 'เปิดใช้', 'สถานะใช้งาน'],
    category: ['category', 'หมวดหมู่', 'หมวด']
  },
  KB_CFG_KEYS: ['S-001', 'GROK_PAUSED_UNTIL'],   // แถวตั้งค่าระบบใน KB (ตรงกับ grok_pause.gs) — ไม่นับเป็นรหัสแถว
  DEFAULT_ID_PREFIX: 'KB-',
  DEFAULT_CATEGORY: 'LEARNED',                   // ใช้เฉพาะถ้าชีตมีคอลัมน์หมวดหมู่แยกจากรหัส

  CACHE_PREFIX: 'LEARN_CUST_',
  LAST_USER_KEY: 'LEARN_LAST_CUSTOMER',          // userId ลูกค้ารายล่าสุดที่ทักเข้ามา (ใช้กับ #ตอบล่าสุด)
  LINE_ID_RE: /^[UCR][0-9a-f]{32}$/,             // รูปแบบ userId/groupId/roomId ของ LINE
  CACHE_TTL_SEC: 21600,                          // เก็บข้อความลูกค้าล่าสุดไว้รอแอดมินตอบ 6 ชม. (สูงสุดของ CacheService)
  MAX_CUSTOMER_MSGS: 3,                          // รวมข้อความลูกค้าล่าสุดกี่ข้อความต่อคู่
  MAX_TEXT_LEN: 500,
  MIN_REPLY_LEN: 4,                              // ตอบสั้นกว่านี้ (เช่น "ok") ไม่เก็บ
  MAX_BATCH: 20,                                 // กลั่นต่อรอบไม่เกินกี่แถว (กัน timeout/โควตา)
  PUSH_CHUNK: 4500,

  TOKEN_PROP: 'LINE_CHANNEL_TOKEN',
  TARGET_PROPS: ['ADMIN_GROUP_ID', 'ADMIN_LINE_USER_ID'],   // ส่งเข้ากลุ่มแอดมินก่อน ไม่มีค่อยใช้ userId แอดมิน
  GROK_KEY_PROP: 'GROK_API_KEY',                 // ค่าสมมติ — ถ้า Grok.gs เดิมใช้ชื่ออื่น แก้ที่นี่ หรือกำหนด CALL_GROK
  GROK_MODEL_PROP: 'GROK_MODEL',
  GROK_MODEL_DEFAULT: 'grok-4',
  GROK_URL: 'https://api.x.ai/v1/chat/completions',
  CALL_GROK: null    // LEARN_NEXT.CALL_GROK = function (system, user) { return {code, body, text}; }
};

var LEARN_EXAMPLE_INPUT = 'ลูกค้าถาม "สั่ง 2 ลังค่าส่งเท่าไหร่ครับ" / แอดมินตอบ "ค่าส่งเย็นลังละ 100 ครับ 2 ลังก็ 200 รวมค่าเบียร์ได้เลย"';
var LEARN_EXAMPLE_A = 'ค่าจัดส่งแบบควบคุมความเย็น (แช่เย็น) คิด 100 บาท ต่อ 1 ลัง ทุกรุ่นครับ';

/** Prompt กลั่นความรู้ — รูปแบบ q ขึ้นกับ LEARN_NEXT.KB_QUESTION_MODE (KEYWORDS | SENTENCE) */
function learnDistillPrompt_() {
  var kw = LEARN_NEXT.KB_QUESTION_MODE !== 'SENTENCE';
  return [
    'คุณคือผู้ช่วยสร้างฐานความรู้ของร้านเบียร์ Hopsyard',
    'ได้รับคู่ [ข้อความลูกค้า] / [แอดมินตอบ] หลายแถว ให้กลั่นแต่ละแถวเป็นคู่ Q&A สั้นๆ ที่เป็นกลางและใช้ซ้ำกับลูกค้าคนอื่นได้',
    '',
    'กติกา:',
    '- ตัดคำฟุ่มเฟือย คำทักทาย ชื่อลูกค้า เบอร์โทร ที่อยู่ เลขบิล ออกทั้งหมด',
    kw
      ? '- q = คำสำคัญ/คีย์เวิร์ดสั้นๆ 3–' + LEARN_NEXT.MAX_KEYWORDS + ' คำ คั่นด้วยเครื่องหมายจุลภาค (,) ไม่ใช่ประโยคคำถาม ใช้คำที่ลูกค้าพิมพ์จริงและเป็นไปได้ที่จะปรากฏในข้อความลูกค้า (รวมคำพ้อง/คำเรียกอื่น) แต่ละคำสั้นไม่เกิน ' + LEARN_NEXT.MAX_KEYWORD_LEN + ' ตัวอักษร ไม่ใส่คำกว้างเกินไปอย่าง "เท่าไหร่" "ยังไง" "ครับ" ไม่อ้างถึงลูกค้าคนใดคนหนึ่ง'
      : '- q = คำถามทั่วไปแบบกลาง ๆ (ไม่อ้างถึงลูกค้าคนใดคนหนึ่ง)',
    '- a = คำตอบที่สรุปจากที่แอดมินตอบเท่านั้น ห้ามเติมตัวเลข เงื่อนไข หรือข้อเท็จจริงที่แอดมินไม่ได้พูด',
    '- ถ้าแถวนั้นไม่มีความรู้ที่ใช้ซ้ำได้ (ทักทาย คุยเล่น เรื่องเฉพาะออเดอร์เดียว นัดหมายส่วนตัว) ให้ใส่ "skip": true',
    '',
    'ตัวอย่าง',
    'Input: ' + LEARN_EXAMPLE_INPUT,
    'Output: ' + JSON.stringify({ row: '<เลขแถว>', q: kw ? 'ค่าส่ง,ค่าจัดส่ง,ส่งเย็น,แช่เย็น,ค่าส่งเบียร์' : 'ค่าจัดส่งเบียร์คิดยังไง', a: LEARN_EXAMPLE_A }),
    '',
    'รูปแบบผลลัพธ์: JSON array อย่างเดียว ไม่มีข้อความอื่น ไม่มี code fence — [{"row": 12, "q": "...", "a": "..."}, {"row": 13, "skip": true}]',
    'ต้องมีสมาชิกครบทุกแถวที่ได้รับ ใช้ค่า row ตามที่ให้มาเท่านั้น'
  ].join('\n');
}

/** ทำ q ให้ตรงโหมด: KEYWORDS → ตัดซ้ำ/ว่าง/ยาวเกิน จำกัดจำนวน คั่นด้วย "," (ไม่เว้นวรรค); SENTENCE → trim */
function learnNormalizeQ_(q) {
  q = String(q == null ? '' : q);
  if (LEARN_NEXT.KB_QUESTION_MODE === 'SENTENCE') return q.trim();
  var seen = {}, out = [];
  q.split(/[,，、;\n]+/).forEach(function (k) {
    k = k.trim().toLowerCase();
    if (!k || k.length > LEARN_NEXT.MAX_KEYWORD_LEN || seen[k]) return;
    seen[k] = true; out.push(k);
  });
  return out.slice(0, LEARN_NEXT.MAX_KEYWORDS).join(',');
}

/* ---------- ยูทิลิตี้ ---------- */
function learnNorm_(s) { return String(s == null ? '' : s).toLowerCase().replace(/[\s_\-]+/g, ''); }

/** ปิดบังเบอร์โทร/อีเมล/เลขยาวก่อนเก็บและก่อนส่ง Grok */
function learnMask_(text) {
  return String(text == null ? '' : text)
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[อีเมล]')
    .replace(/(?:\+?66|0)\d(?:[-\s]?\d){7,8}/g, '[เบอร์]')
    .replace(/\d{10,}/g, '[เลข]')
    .slice(0, LEARN_NEXT.MAX_TEXT_LEN);
}

function learnQueueSheet_() {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(LEARN_NEXT.QUEUE_SHEET);
  if (!sh) {
    sh = ss.insertSheet(LEARN_NEXT.QUEUE_SHEET);
    sh.getRange(1, 1, 1, LEARN_NEXT.QUEUE_HEAD.length).setValues([LEARN_NEXT.QUEUE_HEAD]);
    sh.setFrozenRows(1);
  }
  return sh;
}
/** สร้างแท็บคิว (ถ้ายังไม่มี) — รันมือครั้งเดียวตอนติดตั้ง */
function setupChatLearningQueue_() { return learnQueueSheet_().getName(); }

/* ---------- 1) เก็บคู่สนทนา ---------- */
function learnCacheKey_(userId) { return LEARN_NEXT.CACHE_PREFIX + userId; }

/** เรียกทุกครั้งที่ลูกค้าส่งข้อความ (จาก webhook เดิม) — เก็บแค่ใน Cache ชั่วคราว ยังไม่ลงชีต */
function learnRememberCustomerMsg_(userId, text) {
  var t = learnMask_(text).trim();
  if (!userId || !t) return false;
  var cache = CacheService.getScriptCache(), key = learnCacheKey_(userId), list = [];
  try { list = JSON.parse(cache.get(key) || '[]'); } catch (e) { list = []; }
  list.push(t);
  cache.put(key, JSON.stringify(list.slice(-LEARN_NEXT.MAX_CUSTOMER_MSGS)), LEARN_NEXT.CACHE_TTL_SEC);
  cache.put(LEARN_NEXT.LAST_USER_KEY, String(userId), LEARN_NEXT.CACHE_TTL_SEC);
  return true;
}

/**
 * เรียกเมื่อแอดมินพิมพ์ตอบในแชตลูกค้า (รวมช่วงที่เปิด #พัก grok) — จับคู่กับข้อความลูกค้าล่าสุดแล้วลงคิว PENDING
 * คืน true ถ้าบันทึกแล้ว; ข้ามคำสั่ง # / ตอบสั้นเกินไป / ไม่มีข้อความลูกค้าให้จับคู่
 */
function learnRecordAdminReply_(customerUserId, adminText) {
  var reply = learnMask_(adminText).trim();
  if (!customerUserId || reply.length < LEARN_NEXT.MIN_REPLY_LEN || reply.charAt(0) === '#') return false;
  var cache = CacheService.getScriptCache(), key = learnCacheKey_(customerUserId), list = [];
  try { list = JSON.parse(cache.get(key) || '[]'); } catch (e) { list = []; }
  if (!list.length) return false;
  learnQueueSheet_().appendRow([new Date(), customerUserId, list.join(' / '), reply, '', '', 'PENDING']);
  cache.remove(key);                                      // ข้อความลูกค้าชุดนี้ถูกจับคู่แล้ว
  return true;
}

/* ---------- 2) Daily Digest ---------- */
function learnGrokDefault_(system, user) {
  var p = PropertiesService.getScriptProperties(), key = p.getProperty(LEARN_NEXT.GROK_KEY_PROP);
  if (!key) throw new Error('ไม่พบ Script Property ' + LEARN_NEXT.GROK_KEY_PROP);
  var res = UrlFetchApp.fetch(LEARN_NEXT.GROK_URL, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + key },
    payload: JSON.stringify({
      model: p.getProperty(LEARN_NEXT.GROK_MODEL_PROP) || LEARN_NEXT.GROK_MODEL_DEFAULT,
      temperature: 0.2, max_tokens: 3000,
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }]
    })
  });
  var code = res.getResponseCode(), body = res.getContentText(), text = '';
  if (code === 200) { try { text = JSON.parse(body).choices[0].message.content || ''; } catch (e) { text = ''; } }
  return { code: code, body: body, text: String(text).trim() };
}
function learnCallGrok_(system, user) {
  return (typeof LEARN_NEXT.CALL_GROK === 'function' ? LEARN_NEXT.CALL_GROK : learnGrokDefault_)(system, user);
}

/** แปลงคำตอบ Grok เป็น array — ทนต่อ code fence/ข้อความนำหน้า */
function learnParseJsonArray_(text) {
  var s = String(text || ''), a = s.indexOf('['), b = s.lastIndexOf(']');
  if (a < 0 || b <= a) throw new Error('Grok ไม่ได้ตอบเป็น JSON array');
  var arr = JSON.parse(s.slice(a, b + 1));
  if (!Array.isArray(arr)) throw new Error('Grok ไม่ได้ตอบเป็น JSON array');
  return arr;
}

function learnPush_(text) {
  var p = PropertiesService.getScriptProperties(), to = '';
  LEARN_NEXT.TARGET_PROPS.forEach(function (k) { if (!to) to = p.getProperty(k) || ''; });
  return learnPushTo_(to, text);
}
/** push ไปปลายทางที่ระบุ — คืน true เฉพาะส่งสำเร็จจริง; ไม่มี token/ปลายทาง = dry-run (log) คืน false */
function learnPushTo_(to, text) {
  var token = PropertiesService.getScriptProperties().getProperty(LEARN_NEXT.TOKEN_PROP);
  if (!token || !to) { Logger.log('[learn DRY-RUN -> ' + to + '] ' + text); return false; }
  var res = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + token },
    payload: JSON.stringify({ to: to, messages: [{ type: 'text', text: String(text).slice(0, 4900) }] })
  });
  return res.getResponseCode() === 200;
}
function learnPushChunked_(blocks) {   // ตัดเป็นหลายข้อความตามบล็อก ไม่ให้เกินลิมิต LINE
  var cur = '';
  blocks.forEach(function (b) {
    if (cur && (cur + '\n\n' + b).length > LEARN_NEXT.PUSH_CHUNK) { learnPush_(cur); cur = b; }
    else cur = cur ? cur + '\n\n' + b : b;
  });
  if (cur) learnPush_(cur);
}

/** รายวันด้วย Time trigger — กลั่นแถว PENDING ที่ยังไม่มี DistilledQ/A แล้วแจ้งแอดมินพร้อมเลขแถว */
function dailyKnowledgeDigest_() {
  if (typeof isGrokPaused_ === 'function' && isGrokPaused_()) return { skipped: 'grok-paused' };   // ไม่ใช้โควตาตอนพัก
  var sh = learnQueueSheet_(), vals = sh.getDataRange().getValues(), todo = [], undecided = [];
  for (var i = 1; i < vals.length; i++) {
    var r = vals[i];
    if (String(r[6]).trim() !== 'PENDING') continue;
    if (r[4] && r[5]) { undecided.push(i + 1); continue; }              // กลั่นแล้ว รอแอดมินตัดสิน
    if (String(r[2]).trim() && String(r[3]).trim()) todo.push({ row: i + 1, customer: learnMask_(r[2]), admin: learnMask_(r[3]) });
  }
  todo = todo.slice(0, LEARN_NEXT.MAX_BATCH);
  var blocks = [], ignored = 0, done = 0;
  if (todo.length) {
    var res = learnCallGrok_(learnDistillPrompt_(), JSON.stringify(todo.map(function (t) {
      return { row: t.row, customer: t.customer, admin: t.admin };
    })));
    if (res.code !== 200) throw new Error('Grok ตอบ HTTP ' + res.code + ' — คงสถานะ PENDING ไว้ ลองใหม่รอบหน้า');
    var byRow = {};
    learnParseJsonArray_(res.text).forEach(function (o) { if (o && o.row) byRow[Number(o.row)] = o; });
    todo.forEach(function (t) {
      var o = byRow[t.row];
      if (!o) return;                                                      // Grok ไม่ตอบแถวนี้ → ค้าง PENDING รอบหน้า
      var q = learnNormalizeQ_(o.q), a = String(o.a || '').trim();
      if (o.skip === true || !q || !a) { sh.getRange(t.row, 7).setValue('IGNORED'); ignored++; return; }
      sh.getRange(t.row, 5, 1, 2).setValues([[q, a]]);
      blocks.push('แถว ' + t.row + '\nQ: ' + q + '\nA: ' + a + '\n→ #จำ ' + t.row + '  |  #ลบทิ้ง ' + t.row);
      done++;
    });
  }
  if (blocks.length || undecided.length) {
    var head = '🧠 สรุปความรู้ประจำวัน — กลั่นใหม่ ' + done + ' รายการ' + (ignored ? ' (ข้ามอัตโนมัติ ' + ignored + ' แถวที่ไม่มีความรู้ใช้ซ้ำ → IGNORED)' : '') +
      (undecided.length ? '\nค้างรอตัดสินจากก่อนหน้า: แถว ' + undecided.join(', ') : '');
    learnPushChunked_([head].concat(blocks));
  }
  return { distilled: done, ignored: ignored, undecided: undecided.length };
}

/* ---------- 3) Knowledge_Base: ตรวจโครงสร้างแล้วต่อท้าย ---------- */
function learnFindCols_(head, aliases, pinned) {   // คืน array ของ index (0-based) ที่หัวคอลัมน์ตรงชื่อ
  var wanted = [].concat(pinned || aliases).map(learnNorm_), out = [];
  head.forEach(function (h, c) { if (wanted.indexOf(learnNorm_(h)) >= 0) out.push(c); });
  return out;
}
/** ตรวจหัวคอลัมน์ Knowledge_Base จริง → {id, question[], answer, active, category, width} (-1 = ไม่มี) */
function kbDetectColumns_(head) {
  var P = LEARN_NEXT.KB_COLS, A = LEARN_NEXT.KB_ALIASES;
  var id = learnFindCols_(head, A.id, P.id), q = learnFindCols_(head, A.question, P.question),
      ans = learnFindCols_(head, A.answer, P.answer), act = learnFindCols_(head, A.active, P.active),
      cat = learnFindCols_(head, A.category, P.category);
  if (!q.length || !ans.length)
    throw new Error('จับคู่หัวคอลัมน์ ' + LEARN_NEXT.KB_SHEET + ' ไม่ได้ (คำถาม/คีย์เวิร์ด หรือ คำตอบ) — หัวที่พบ: [' +
      head.join(' | ') + '] → กำหนด LEARN_NEXT.KB_COLS ให้ตรงชีตจริง');
  return { id: id.length ? id[0] : -1, question: q, answer: ans[0], active: act.length ? act[0] : -1,
           category: cat.length ? cat[0] : -1, width: head.length };
}

/** รหัสแถวถัดไป: เลือก prefix ที่ใช้มากสุด (ข้ามแถวตั้งค่าระบบ) แล้ว +1 คงความกว้างเลขเดิม; ไม่มีรหัสเดิมเริ่ม KB-001 */
function kbNextId_(ids) {
  var groups = {}, best = null;
  ids.forEach(function (raw) {
    var s = String(raw == null ? '' : raw).trim();
    if (!s || LEARN_NEXT.KB_CFG_KEYS.indexOf(s) >= 0) return;
    var m = /^(.*?)(\d+)$/.exec(s);
    if (!m) return;
    var g = groups[m[1]] || (groups[m[1]] = { prefix: m[1], n: 0, max: 0, width: 0 });
    g.n++; g.max = Math.max(g.max, Number(m[2])); g.width = Math.max(g.width, m[2].length);
  });
  Object.keys(groups).forEach(function (k) {
    var g = groups[k];
    if (!best || g.n > best.n || (g.n === best.n && g.max > best.max)) best = g;
  });
  if (!best) return LEARN_NEXT.DEFAULT_ID_PREFIX + '001';
  var num = String(best.max + 1);
  while (num.length < best.width) num = '0' + num;
  return best.prefix === '' ? Number(num) : best.prefix + num;
}

/** ดูแถวบนๆ ของ KB ว่าคอลัมน์คำถามใช้คีย์เวิร์ด (a,b,c) หรือประโยคเต็ม → {style, samples} */
function kbSampleStyle_(body, qCols) {
  var samples = [], kw = 0, sent = 0;
  body.forEach(function (r) {
    if (samples.length >= 5 || LEARN_NEXT.KB_CFG_KEYS.indexOf(String(r[0]).trim()) >= 0) return;
    var v = String(r[qCols[0]] == null ? '' : r[qCols[0]]).trim();
    if (!v) return;
    samples.push(v);
    var parts = v.split(/[,，]/).map(function (x) { return x.trim(); });
    var short = parts.every(function (x) { return x.length <= LEARN_NEXT.MAX_KEYWORD_LEN; });
    // มีจุลภาคและทุกคำสั้น = คีย์เวิร์ด; คำเดียวสั้นๆ ไม่มีช่องว่าง (เช่น "ราคา") ก็นับเป็นคีย์เวิร์ดที่มีคำเดียว
    if (short && (v.indexOf(',') >= 0 || (v.length <= 12 && !/\s/.test(v)))) kw++; else sent++;
  });
  return { style: !samples.length ? 'UNKNOWN' : kw > sent ? 'KEYWORDS' : sent > kw ? 'SENTENCE' : 'MIXED', samples: samples };
}

/** อ่านอย่างเดียว: แสดงผลการจับคู่คอลัมน์ + รหัสถัดไป + ตัวอย่างข้อมูลแถวบนๆ (คีย์เวิร์ดหรือประโยคเต็ม) ใช้ตรวจก่อนเปิดใช้จริง */
function kbSchemaReport_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(LEARN_NEXT.KB_SHEET);
  if (!sh) throw new Error('ไม่พบแท็บ ' + LEARN_NEXT.KB_SHEET);
  var vals = sh.getDataRange().getValues(), head = vals[0], c = kbDetectColumns_(head), body = vals.slice(1);
  var name = function (i) { return i < 0 ? '(ไม่มี)' : 'คอลัมน์ ' + (i + 1) + ' "' + head[i] + '"'; };
  var st = kbSampleStyle_(body, c.question), mode = LEARN_NEXT.KB_QUESTION_MODE;
  var rep = 'ID: ' + name(c.id) + '\nคำถาม/คีย์เวิร์ด: ' + c.question.map(name).join(', ') + '\nคำตอบ: ' + name(c.answer) +
    '\nActive: ' + name(c.active) + '\nหมวดหมู่: ' + name(c.category) +
    (c.id >= 0 ? '\nรหัสแถวถัดไป: ' + kbNextId_(body.map(function (r) { return r[c.id]; })) : '') +
    '\nรูปแบบคอลัมน์คำถามที่พบ: ' + st.style + ' (ตั้งค่า KB_QUESTION_MODE = ' + mode + ')' +
    (st.samples.length ? '\nตัวอย่าง:\n' + st.samples.map(function (x) { return ' - ' + x.slice(0, 60); }).join('\n') : '');
  if ((st.style === 'KEYWORDS' || st.style === 'SENTENCE') && st.style !== mode)
    rep += '\n⚠️ รูปแบบในชีต (' + st.style + ') ไม่ตรงกับ KB_QUESTION_MODE (' + mode + ') — ปรับ LEARN_NEXT.KB_QUESTION_MODE ให้ตรงก่อนกด #จำ';
  Logger.log(rep);
  return rep;
}

/** ต่อท้าย Knowledge_Base ตามโครงสร้างจริง; คืน {id, row, duplicate} */
function kbAppend_(q, a) {
  var sh = SpreadsheetApp.getActive().getSheetByName(LEARN_NEXT.KB_SHEET);
  if (!sh) throw new Error('ไม่พบแท็บ ' + LEARN_NEXT.KB_SHEET);
  var vals = sh.getDataRange().getValues(), c = kbDetectColumns_(vals[0]), body = vals.slice(1);
  var dupAt = -1;
  body.forEach(function (r, i) {
    if (dupAt < 0 && String(r[c.answer]).trim() === a && c.question.some(function (qc) { return String(r[qc]).trim() === q; })) dupAt = i + 2;
  });
  if (dupAt > 0) return { id: c.id >= 0 ? body[dupAt - 2][c.id] : '', row: dupAt, duplicate: true };
  var row = [], id = '';
  for (var k = 0; k < c.width; k++) row.push('');
  c.question.forEach(function (qc) { row[qc] = q; });
  row[c.answer] = a;
  if (c.id >= 0) { id = kbNextId_(body.map(function (r) { return r[c.id]; })); row[c.id] = id; }
  if (c.active >= 0) row[c.active] = true;
  if (c.category >= 0) row[c.category] = LEARN_NEXT.DEFAULT_CATEGORY;
  sh.appendRow(row);
  return { id: id, row: sh.getLastRow(), duplicate: false };
}

/* ---------- 4) คำสั่งแอดมิน ---------- */
function learnParseRows_(arg) {
  var rows = String(arg || '').split(/[\s,]+/).filter(Boolean).map(Number);
  var ok = rows.length > 0 && rows.every(function (n) { return isFinite(n) && n >= 2 && Math.floor(n) === n; });
  return ok ? rows : null;
}

/** #ตอบล่าสุด [ข้อความ] / #ตอบ [userId] [ข้อความ] → {userId ('' = ลูกค้าล่าสุด), message} หรือ null */
function learnParseReplyCommand_(text) {
  var t = String(text || '').trim(), m = /^#ตอบล่าสุด(?:\s+([\s\S]*))?$/.exec(t);
  if (m) return { userId: '', message: (m[1] || '').trim() };
  m = /^#ตอบ(?:\s+(\S+)(?:\s+([\s\S]*))?)?$/.exec(t);
  return m ? { userId: m[1] || '(none)', message: (m[2] || '').trim() } : null;
}

/**
 * บอทส่งข้อความแทนแอดมินผ่าน LINE Push แล้วบันทึกคู่ [ลูกค้า + ตอบ] ลงคิวทันที
 * (ใช้แทนการตอบใน LINE OA Manager ที่ Webhook ไม่ส่ง Event ฝั่งแอดมินกลับมา)
 * บันทึกเฉพาะเมื่อส่งสำเร็จจริง; ส่งแล้วแต่ไม่มีข้อความลูกค้าให้จับคู่ = ส่งอย่างเดียว ไม่ลงคิว
 */
function learnAdminReply_(userId, message) {
  var last = userId === '';
  if (last) userId = CacheService.getScriptCache().get(LEARN_NEXT.LAST_USER_KEY) || '';
  if (last && !userId) return 'ไม่มีลูกค้ารายล่าสุดใน Cache (หมดอายุ/ยังไม่มีใครทัก) — ใช้ #ตอบ [userId] [ข้อความ] แทน';
  if (!LEARN_NEXT.LINE_ID_RE.test(userId)) return 'userId ไม่ถูกต้อง — ใช้แบบนี้: #ตอบ [userId] [ข้อความ] หรือ #ตอบล่าสุด [ข้อความ]';
  if (!message) return 'ยังไม่มีข้อความ — ใช้แบบนี้: ' + (last ? '#ตอบล่าสุด [ข้อความ]' : '#ตอบ ' + userId + ' [ข้อความ]');
  if (!learnPushTo_(userId, message)) return 'ส่งไม่สำเร็จ (ยังไม่ได้ตั้ง ' + LEARN_NEXT.TOKEN_PROP + ' หรือ LINE ปฏิเสธ) — ไม่ได้บันทึกคู่';
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    if (!learnRecordAdminReply_(userId, message)) return 'ส่งให้ลูกค้าแล้ว ✅ แต่ไม่ได้บันทึกคู่ (ไม่มีข้อความลูกค้ารอจับคู่ หรือข้อความสั้นกว่า ' + LEARN_NEXT.MIN_REPLY_LEN + ' ตัวอักษร)';
    return 'ส่งให้ลูกค้าแล้ว ✅ และบันทึกคู่ลง ' + LEARN_NEXT.QUEUE_SHEET + ' แถว ' + learnQueueSheet_().getLastRow() + ' (PENDING)';
  } finally {
    lock.releaseLock();
  }
}

/** คืน string ถ้าเป็นคำสั่ง #ตอบ / #ตอบล่าสุด / #จำ / #ลบทิ้ง, null ถ้าไม่ใช่ — isAdmin ใช้ตัวเช็กเดิมใน V124.gs */
function handleLearningAdminCommand_(text, isAdmin) {
  var rp = learnParseReplyCommand_(text);
  if (rp) return isAdmin ? learnAdminReply_(rp.userId, rp.message) : 'คำสั่งนี้ใช้ได้เฉพาะแอดมิน';
  var m = /^(#จำ|#ลบทิ้ง)(?:\s+([\s\S]*))?$/.exec(String(text || '').trim());
  if (!m) return null;
  if (!isAdmin) return 'คำสั่งนี้ใช้ได้เฉพาะแอดมิน';
  var cmd = m[1], rows = learnParseRows_(m[2]);
  if (!rows) return 'ใช้แบบนี้: ' + cmd + ' [เลขแถว] เช่น ' + cmd + ' 12 (เลขแถวจากแท็บ ' + LEARN_NEXT.QUEUE_SHEET + ')';
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var sh = learnQueueSheet_();
    return rows.map(function (n) {
      if (n > sh.getLastRow()) return 'แถว ' + n + ': ไม่มีในคิว';
      var r = sh.getRange(n, 1, 1, LEARN_NEXT.QUEUE_HEAD.length).getValues()[0], st = String(r[6]).trim();
      if (st !== 'PENDING') return 'แถว ' + n + ': สถานะ ' + (st || '(ว่าง)') + ' แล้ว ไม่ทำซ้ำ';
      if (cmd === '#ลบทิ้ง') { sh.getRange(n, 7).setValue('IGNORED'); return 'แถว ' + n + ': ลบทิ้งแล้ว (IGNORED)'; }
      var q = String(r[4]).trim(), a = String(r[5]).trim();
      if (!q || !a) return 'แถว ' + n + ': ยังไม่มี DistilledQ/A (รอสรุปรายวัน หรือกรอกเองในชีตก่อน)';
      try {
        var res = kbAppend_(q, a);
        sh.getRange(n, 7).setValue('APPROVED');
        return 'แถว ' + n + ': จำแล้ว ✅ ' + (res.duplicate ? 'มีใน ' + LEARN_NEXT.KB_SHEET + ' แถว ' + res.row + ' อยู่แล้ว (ไม่เพิ่มซ้ำ)'
          : '→ ' + LEARN_NEXT.KB_SHEET + ' แถว ' + res.row + (res.id !== '' ? ' รหัส ' + res.id : ''));
      } catch (e) {
        return 'แถว ' + n + ': จำไม่สำเร็จ — ' + e.message;     // คง PENDING ไว้ ไม่เขียนครึ่งๆ กลางๆ
      }
    }).join('\n');
  } finally {
    lock.releaseLock();
  }
}

/** ติดตั้ง trigger รายวัน 21:00 — รันมือครั้งเดียว ตั้งแต่ 16 ธ.ค. 2026 09:00 น. เป็นต้นไป */
function installLearningTrigger_() {
  if (Date.now() < new Date(LEARN_NEXT.GO_LIVE).getTime())
    throw new Error('ยังไม่ถึงเวลาเปิดใช้ (' + LEARN_NEXT.GO_LIVE + ')');
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'dailyKnowledgeDigest_') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('dailyKnowledgeDigest_').timeBased().everyDays(1).atHour(21).inTimezone(LEARN_NEXT.TZ).create();
}
