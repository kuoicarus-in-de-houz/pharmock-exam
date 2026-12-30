# 藥師國考模擬測驗網站（非官方）

網站：https://kuoicarus-in-de-houz.github.io/pharmock-exam/

仿照實際電腦化測驗操作流程的練習網站，與考選部無關。改寫題僅供練習，答案僅供參考。

- 考科：藥學（四）、（五）、（六），106 年第一次～115 年第二次，共 60 回；藥學（一）、（二）、（三）題庫建置中
- 題目來源：考選部考畢試題查詢平臺 https://wwwq.moex.gov.tw/exam/wFrmExamQandASearch.aspx
- 作答紀錄只存在使用者自己的瀏覽器；身分證欄位不檢查、不儲存

## 檔案
| 位置 | 內容 |
|---|---|
| `index.html`、`style.css`、`app.js` | 網站本體 |
| `data/` | 題目資料，由程式轉出，不要手動改 |
| `images/ph4/`、`images/ph6/` | 題目附圖，按科目分 |
| `tools/build_data.py` | 把整理題庫轉成 `data/` |
| `tools/test.py` | 自動測試（需要 Python 套件 playwright 與 Chrome） |

## 在自己的電腦上打開
直接點 `index.html` 會載不到題目，要先在這個資料夾執行：

    python3 -m http.server 8000

再用瀏覽器開 http://localhost:8000

## 更新題庫
題目和考科設定（`考科設定.json`）以整理題庫為準，不在這個 repo。轉檔程式會先檢查題庫，有錯就列出來並停止，不動網站資料。更新後執行：

    python3 tools/build_data.py <整理題庫資料夾> .
    python3 tools/test.py <整理題庫資料夾> .
