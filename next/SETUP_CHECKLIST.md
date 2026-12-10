# Setup Checklist — โมดูลเสริม (draft) · เปิดใช้ได้ไม่ก่อน 16 ธ.ค. 2026 เวลา 09:00 น.

> ไฟล์จริง (`รหัส.gs`, `V124.gs`, `Grok.gs`, roadmap) อยู่ใน Google Drive `Hopsyard_Next_8Dec` + Apps Script Editor ไม่ได้อยู่ใน repo นี้
> ชื่อแท็บ/หัวคอลัมน์ด้านล่างยังเป็น **ค่าสมมติ** — เทียบกับชีตจริงแล้วแก้ที่ `HY_NEXT` / `GROK_NEXT` ต้นไฟล์
> มาตรฐาน: 1 ลัง = 12 ชิ้น ทุกรุ่น · ค่าส่งเย็น 100 บาท/ลัง · คำสั่งแอดมินขึ้นต้น `#`

## แท็บ/คอลัมน์ใน Google Sheets
| แท็บ | สิ่งที่ต้องทำ | คอลัมน์ |
|---|---|---|
| `Credit_Accounts` | **สร้างใหม่** | CustomerId, Name, Phone, TermDays (7/15), CreditLimit, Active, **RepId** (001–009) |
| `Credit_Bills` | **สร้างใหม่** | BillId, OrderId, CustomerId, IssueDate, TermDays, DueDate, Amount, Paid, PaidDate, Status, LastReminded, **RepId** |
| `Sales_Reps` | **ใช้ของเดิม ไม่แก้** | ต้องมีหัวคอลัมน์ `RepId` (001–009) — ใช้ตรวจรหัสตอนออกบิล |
| แท็บสินค้า/สต็อกหลักเดิม | **ใช้ของเดิม ไม่สร้าง `Stock` ซ้ำ** | แก้ `STOCK_SHEET`, `STOCK_COLS`, `STOCK_UNIT` ให้ตรง (ต้องมีรุ่น + ยอดคงเหลือ; `LowStockCrates` ทางเลือก ไม่มี = เกณฑ์ 5 ลัง) |
| `Knowledge_Base` | ใช้ของเดิม | Keywords, Answer, Active (ตอบตอน Grok พัก) · แถวตั้งค่า `S-001` (ถ้าใช้) ถูกข้ามตอนค้นคำตอบ · `#จำ` ต่อท้ายแถวใหม่ให้ตามหัวคอลัมน์จริง (ดูหัวข้อ auto_learning) |
| `Chat_Learning_Queue` | **สร้างใหม่** (สคริปต์สร้างให้เองตอนมีแถวแรก หรือรัน `setupChatLearningQueue_()`) | Timestamp, UserId, CustomerMsg, AdminReply, DistilledQ, DistilledA, Status (`PENDING` / `APPROVED` / `IGNORED`) |
| แท็บรายการ/ออเดอร์ (สำหรับ `boy_nagger.gs`) | **ใช้ของเดิม ไม่แก้** | แก้ `BOY_NEXT.SHEET_ORDERS` / `COLS` / `REQUIRED_FIELDS` / `CLOSED_STATUSES` / `WAITING_STATUSES` ให้ตรง (ต้องมี OrderId, Timestamp, RepId, Status + คอลัมน์สลิป/ที่อยู่) — ตอนนี้เป็นค่าสมมติ |

การกันเตือนซ้ำรายวันเก็บใน ScriptProperties (`LOWSTOCK_ALERTED_<รุ่น>`) จึงไม่ต้องเพิ่มคอลัมน์ในแท็บสต็อกหลัก

## Script Properties
| Key | ใช้ทำอะไร |
|---|---|
| `GROK_PAUSED_UNTIL` | epoch ms — สคริปต์สร้าง/ลบเอง; ถ้าไม่มี จะลองอ่านแถว `S-001` (หรือ `GROK_PAUSED_UNTIL`) ใน `Knowledge_Base` คอลัมน์ B (อ่านอย่างเดียว) |
| `GROK_API_KEY` / `GROK_MODEL` | คีย์ + ชื่อโมเดล xAI ที่ `boy_nagger.gs` และ `auto_learning.gs` ใช้เรียก Grok (ค่าสมมติ — ถ้า `Grok.gs` เดิมเก็บคีย์ชื่ออื่น ให้แก้ `GROK_KEY_PROP` ที่ต้นไฟล์ หรือกำหนด `BOY_NEXT.CALL_GROK` / `LEARN_NEXT.CALL_GROK` ให้เรียกฟังก์ชันเดิม) |
| `BOY_TARGET_ID` | LINE userId/groupId ที่รับข้อความตามบอย (ไม่ตั้ง = dry-run แค่ log ไม่ส่ง) |
| `ADMIN_GROUP_ID` | กลุ่มแอดมินที่รับสรุปความรู้รายวัน (ไม่ตั้งจะใช้ `ADMIN_LINE_USER_ID`; ไม่มีทั้งคู่ = dry-run) |
| `BOY_NAG_STATE` | สคริปต์สร้างเอง — ประวัติเตือน L1/L2/L3 ต่อรายการ (กันส่งซ้ำ) ห้ามแก้มือ |
| `LINE_CHANNEL_TOKEN` / `ADMIN_LINE_USER_ID` | push แจ้งแอดมิน (ไม่ตั้ง = dry-run แค่ log) — ถ้าระบบเดิมมีฟังก์ชันแจ้งแอดมินแล้ว ให้ชี้ `notifyAdmin_` ไปใช้ตัวเดิมแทน |

## คำสั่งแอดมิน (ตรงมาตรฐาน `#ตัดชิม`, `#ชิม`, `#สั่งโรงงาน`, `#รับของเข้า`)
`#พัก grok` · `#เปิด grok` · `#สถานะ grok`
ตามบอย (`boy_nagger.gs`): `#อ้อนบอย [รายละเอียด]` (L1) · `#ตามบอย [รายละเอียด]` (L2) · `#ตามบอยด่วน [รายละเอียด]` (L3)
ตอบลูกค้าแทนแอดมิน (`auto_learning.gs`): `#ตอบ [userId] [ข้อความ]` · `#ตอบล่าสุด [ข้อความ]` (ลูกค้ารายล่าสุดที่ทักเข้ามา — จำไว้ใน Cache 6 ชม.)
เรียนรู้ (`auto_learning.gs`): `#จำ [เลขแถว]` · `#ลบทิ้ง [เลขแถว]` (เลขแถวจากแท็บ `Chat_Learning_Queue`, ใส่หลายแถวคั่นด้วยเว้นวรรค/จุลภาค)
หมายเหตุ: `#เปิด grok` ลบได้เฉพาะค่าใน ScriptProperties — ถ้าเวลาพักอ่านมาจากแถว KB ต้องล้างค่าในชีตเอง

## การเชื่อมกับของเดิม (ห้ามวางทับ)
- [ ] เพิ่ม `credit_lowstock.gs`, `grok_pause.gs`, `boy_nagger.gs` และ `auto_learning.gs` เป็น **ไฟล์ใหม่แยก** ใน Apps Script Editor — ไม่แก้เนื้อหา `V124.gs` / `รหัส.gs` / `Grok.gs` (สำรองก่อนทุกครั้ง)
- [ ] `V124.gs`: หาจุดที่รับคำสั่งแอดมิน `#...` แล้วเพิ่ม 2 บรรทัดก่อน dispatcher เดิม: `var g = handleGrokAdminCommand_(text, isAdmin); if (g !== null) return reply(g);` (`isAdmin` ใช้ตัวเช็กเดิม)
- [ ] `Grok.gs`: ห่อจุดเรียก Grok ด้วย `answerWithGrokOrKb_(question, callGrok)` โดย `callGrok` คืน `{code, body, text}`
- [ ] ที่จุดออกบิลเครดิต B2B เรียก `createCreditBill_(orderId, customerId, crates, pricePerCrate, coldShip)`
- [ ] `V124.gs` (ต่อจากบรรทัด `handleGrokAdminCommand_`): `var b = handleBoyAdminCommand_(text, isAdmin); if (b !== null) return reply(b); var l = handleLearningAdminCommand_(text, isAdmin); if (l !== null) return reply(l);`
- [ ] ที่จุดรับข้อความลูกค้า (webhook): เรียก `learnRememberCustomerMsg_(userId, text)` (เก็บใน Cache ชั่วคราว 6 ชม. ยังไม่ลงชีต)
- [ ] ที่จุดที่ระบบเห็นแอดมินตอบลูกค้า (รวมช่วง `#พัก grok`): เรียก `learnRecordAdminReply_(customerUserId, adminText)` — จะลงคิวเฉพาะเมื่อมีข้อความลูกค้าให้จับคู่, ข้ามคำสั่ง `#...` และข้อความสั้นกว่า 4 ตัวอักษร, ปิดบังเบอร์โทร/อีเมลก่อนบันทึก
  - ถ้าแอดมินตอบผ่านแอป LINE OA Manager โดยตรง webhook ไม่เห็นข้อความฝั่งแอดมิน (เก็บคู่ไม่ได้) → ให้ตอบผ่านบอทด้วย `#ตอบ` / `#ตอบล่าสุด` แทน (ดูหัวข้อ auto_learning)
- [ ] ตรวจไม่ให้ชื่อฟังก์ชัน/ตัวแปรชนของเดิม (ทุกชื่อลงท้าย `_` / ใช้ prefix `HY_NEXT`, `GROK_NEXT`)

## boy_nagger.gs (ตามงานบอย รหัส 002)
- [ ] แก้ค่าสมมติต้นไฟล์ (`SHEET_ORDERS`, `COLS`, `REQUIRED_FIELDS`, `CLOSED_STATUSES`, `WAITING_STATUSES`) ให้ตรงชีตจริง — รายการที่ตาม = `RepId` ตรง `002` + ยังไม่ปิด + (ขาดสลิป/ที่อยู่ หรืออยู่สถานะรอ)
- [ ] **`BOY_NEXT.USE_GROK_FOR_NAGGER`** (ค่าเริ่มต้น `false`): `false` = **ไม่ยิง Grok** สุ่มข้อความจากชุดตัวอย่างฝังในโค้ดตามระดับ L1/L2/L3 แล้วต่อท้ายด้วย `📌 [ชื่อบิล/รายละเอียด]` (ประหยัดโทเคน ไม่กระทบโควตา Grok หลัก; ไม่ต้องมี `GROK_API_KEY`) · `true` = ให้ Grok เขียนใหม่ตาม System Prompt
- [ ] ตั้ง `BOY_TARGET_ID` (และ `GROK_API_KEY` เฉพาะเมื่อเปิด `USE_GROK_FOR_NAGGER`) — ไม่ตั้งปลายทาง = dry-run ดูผลใน Logger
- [ ] เกณฑ์ค้าง: >4 ชม. = L1, >12 ชม. = L2, >24 ชม. = L3 — แต่ละระดับต่อรายการส่งครั้งเดียว (เก็บใน `BOY_NAG_STATE`); ช่วง 21:00–08:00 ไม่ส่ง ค้างไว้ส่งตอนเช้า (แก้ `QUIET_*`)
- [ ] (เมื่อเปิด Grok) ข้อความที่ Grok เขียนมีคำ "กรุณา/รบกวน/เรียนแจ้ง/ขออนุญาต" หรือ L2–L3 มี "เค้า" จะถูกสั่งเขียนใหม่ 1 ครั้ง ไม่ผ่านใช้ข้อความตัวอย่างสำรอง · Grok พัก/โควตาเต็ม ก็ใช้ข้อความสำรอง
- [ ] ทดสอบ `#อ้อนบอย` / `#ตามบอย` / `#ตามบอยด่วน` (ทั้งมีและไม่มีรายละเอียด), ผู้ใช้ที่ไม่ใช่แอดมินต้องถูกปฏิเสธ, รัน `boyNaggerCheck_()` มือบนสำเนาชีต แล้วค่อยรัน `installBoyNaggerTrigger_()` (รายชั่วโมง)

## auto_learning.gs (เรียนรู้จากแชต)
- [ ] รัน `kbSchemaReport_()` **ก่อนใช้จริง** ดูว่าจับคู่หัวคอลัมน์ `Knowledge_Base` ถูก (ID / คำถาม-คีย์เวิร์ด / คำตอบ / Active) และรหัสแถวถัดไปถูก — ถ้าจับไม่ได้ `#จำ` จะหยุดและไม่เขียน → ตั้ง `LEARN_NEXT.KB_COLS` เช่น `{ id: 'รหัส', question: ['Keywords'], answer: 'Answer', active: 'Active' }`
- [ ] **ตอบลูกค้าผ่านบอท (ปิดช่องรั่ว OA Manager):** `#ตอบ [userId] [ข้อความ]` หรือ `#ตอบล่าสุด [ข้อความ]` → บอทส่งข้อความหาลูกค้าผ่าน LINE Push (ใช้ `LINE_CHANNEL_TOKEN`) แล้วบันทึกคู่ [ข้อความลูกค้า + คำตอบแอดมิน] ลง `Chat_Learning_Queue` ทันที (PENDING)
  - ต้องมี `learnRememberCustomerMsg_(userId, text)` เรียกจาก webhook ด้วย (ตัวนี้เก็บข้อความลูกค้าและจำ "ลูกค้ารายล่าสุด") · userId ต้องเป็นรูปแบบ LINE (`U` + 32 ตัวฐาน 16)
  - บันทึกคู่เฉพาะเมื่อ push สำเร็จจริง · ถ้าไม่มีข้อความลูกค้ารอจับคู่ (หมดอายุ/ตอบไปแล้ว) หรือคำตอบสั้นกว่า 4 ตัวอักษร จะส่งให้ลูกค้าแต่ไม่ลงคิว และแจ้งแอดมิน · ข้อความที่ส่งให้ลูกค้าเป็นข้อความเดิม (ปิดบังเบอร์เฉพาะตอนบันทึก)
- [ ] **`LEARN_NEXT.KB_QUESTION_MODE`** (ค่าเริ่มต้น `'KEYWORDS'`): `KEYWORDS` = Grok กลั่น `DistilledQ` เป็นคีย์เวิร์ดสั้นๆ คั่น `,` (สูงสุด 8 คำ คำละไม่เกิน 25 ตัวอักษร ตัดซ้ำ/พิมพ์เล็ก) เพื่อให้ฟังก์ชันค้นหาแบบนับคีย์เวิร์ดของ `Grok.gs` จับคู่ได้หลัง `#จำ` · `SENTENCE` = ประโยคคำถามเต็ม · ถ้า Grok ให้คีย์เวิร์ดที่ใช้ไม่ได้ (ว่างหลังทำความสะอาด) แถวนั้นถูกตั้ง `IGNORED`
  - รัน `kbSchemaReport_()` ดู "รูปแบบคอลัมน์คำถามที่พบ" + ตัวอย่างแถวบนๆ ของ `Knowledge_Base` (คีย์เวิร์ดหรือประโยคเต็ม) — ถ้าไม่ตรงกับ `KB_QUESTION_MODE` จะขึ้น ⚠️ ให้แก้ค่าให้ตรงก่อนกด `#จำ`
- [ ] รหัสแถวใหม่: ใช้ prefix ที่พบบ่อยสุดในคอลัมน์ ID (ข้าม `S-001`) แล้ว +1 · ไม่มีคอลัมน์ ID = ไม่ใส่รหัส · มีคอลัมน์หมวดหมู่แยก = ใส่ `LEARNED` · `Active` = TRUE · ถ้าคำถาม+คำตอบเดียวกันมีใน KB แล้ว จะไม่เพิ่มซ้ำ
- [ ] ตรวจรูปแบบคีย์เวิร์ดที่ `Grok.gs` ใช้จริงกับ `kbSchemaReport_()` (เดิม `grok_pause.gs` นับคีย์เวิร์ดคั่น `,` ที่ปรากฏในข้อความลูกค้า) — คีย์เวิร์ดแบบใหม่ต้องสั้นพอจะปรากฏในประโยคลูกค้า
- [ ] ตั้ง `ADMIN_GROUP_ID`, `GROK_API_KEY` · สรุปรายวัน (21:00) หยุดเมื่อ Grok พัก · แถวที่ Grok เห็นว่าไม่มีความรู้ใช้ซ้ำ (ทักทาย/เรื่องเฉพาะออเดอร์) ถูกตั้ง `IGNORED` ให้เองและรายงานจำนวนในสรุป
- [ ] ไม่มีอะไรเข้า `Knowledge_Base` เอง — ต้องผ่าน `#จำ [เลขแถว]` ของแอดมินเท่านั้น · `#ลบทิ้ง` ตั้ง `IGNORED` · ทั้งคู่ทำซ้ำไม่ได้ถ้าสถานะไม่ใช่ `PENDING`
- [ ] ทดสอบ: เก็บคู่ (ทั้งแบบ `#ตอบล่าสุด` และ `#ตอบ [userId]`) → รัน `dailyKnowledgeDigest_()` มือ → `#จำ` / `#ลบทิ้ง` → รัน `installLearningTrigger_()` (รายวัน 21:00)

## ก่อนเปิดใช้
- [ ] ทดสอบบนสำเนาชีต + สำเนาโปรเจกต์ Apps Script ก่อน (ไม่ลองบน v33 Production)
- [ ] ทดสอบ: พัก/เปิด/สถานะ, จำลอง 429, บิลเทอม 7 และ 15 วัน, RepId นอก 001–009 ต้อง error, สต็อกต่ำกว่า 60 ชิ้น
- [ ] ตั้ง Script Properties แล้วรัน `installDailyTriggers_()`, `installBoyNaggerTrigger_()`, `installLearningTrigger_()` ตั้งแต่ 16 ธ.ค. 2026 09:00 น. (ก่อนหน้านั้นทุกฟังก์ชันจะปฏิเสธ)
- [ ] Deploy เวอร์ชันใหม่ + เก็บ URL/เวอร์ชันเดิมไว้ rollback
