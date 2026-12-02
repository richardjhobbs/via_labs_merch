# WIP fixer fixtures

Written by `web/scripts/build-fixer-fixtures.cjs`; edit the script, not the files. Everything is invented. The tests pin "today" to 2 December 2026.

| File | What it exercises |
|---|---|
| `wip-clean-en.xlsx` | 20 POs, one English header row, real Excel dates, four factories (Dhaka Knit, Saigon Garment, Ningbo Hongda, Tiruppur) |
| `wip-messy-hk.xlsx` | Two tabs, merged title rows, two-row headers (色卡批 / 面料到廠 / 產前板 over 計劃 / 實際), Traditional Chinese, `TBC`, `wk 52`, `等面料`, `12/1 rev 15/1`, d/m dates with no year across the Dec to Jan rollover, colour fills |
| `wip-us-dates.csv` | m/d/yyyy dates, US header words (PO#, Vendor, Ship Date) |
| `wip-vietnamese.xlsx` | Vietnamese headers with diacritics, a merged title row, dd/mm/yyyy text dates |
| `whatsapp-ios.txt` | iOS export `[dd/mm/yyyy, hh:mm:ss] Name: text`, multi-line message, `image omitted` with U+200E marks. PO-5102 fabric moves to 9/12 (WIP plan 25/11): WIP out of date. PO-5105 lab dip question unanswered |
| `whatsapp-android.txt` | Android export from a US-English phone (m/d/yy, 12-hour clock), encryption system line, `<Media omitted>`. PO-5202 fabric now 6/12; PO-5203 PP confirmed for 2/12 |
| `wechat-pasted-zh.txt` | Pasted WeChat in Simplified Chinese (`Name 11月26日 上午10:12` then the text). PO-5302 fabric 12月6日; PO-5303 shrinkage |
| `wechat-shot-1.png`, `wechat-shot-2.png` | WeChat screenshots (vision model). PO-5304 lab dip card 12月4日 |
| `whatsapp-bangla.txt` | Bangla script with Bengali numerals in the time stamps. PO-5104 final inspection 16/12; PO-5103 PP 6/12 (buttons late) |
| `whatsapp-hinglish.txt` | Romanised Hindi mixed with English, Android 24-hour. PO-5402 fabric 5/12 |
| `whatsapp-vi-phone.txt` | Phone set to Vietnamese: `SA`/`CH` for AM/PM, localised system line and media line. VN-8802 fabric 3/12 |

The page's sample files (`web/public/fix-samples/`) are copies of `wip-clean-en.xlsx` with `whatsapp-ios.txt` and `wip-messy-hk.xlsx` with `wechat-pasted-zh.txt`.
