# Câu lệnh

Có hai cách gõ câu lệnh, và cả hai dùng chung một danh sách câu lệnh:

- `openalpha <câu lệnh>` là CLI, gõ trong terminal.
- `/<câu lệnh>` chạy trong chat ở terminal và trong mọi kênh bạn đã cấu hình.

Phần giao dịch chỉ có câu lệnh gạch chéo. Nó không có câu lệnh CLI riêng.

Hãy xem trang này như một tấm bản đồ. Muốn biết chính xác cú pháp của bản bạn đang cài, chạy `openalpha help`,
`openalpha help <câu lệnh>` hoặc `openalpha <câu lệnh> --help`. Câu lệnh có câu lệnh con, như `logs`, `key`, `autostart` và `db migrate`, ghi "(mặc định)" cạnh câu lệnh con mặc định trong phần trợ giúp và hiện luôn các cờ của câu lệnh con đó, nên `openalpha logs --help` cũng liệt kê `--lines` và `--follow`.

**Mục lục**

- [Chat giao dịch](#chat-giao-dịch)
- [Hành vi chung](#hành-vi-chung)
- [Danh mục câu lệnh](#danh-mục-câu-lệnh)
- [Chat](#chat)
- [Nghiên cứu](#nghiên-cứu)
- [Dịch vụ nền và chẩn đoán](#dịch-vụ-nền-và-chẩn-đoán)
- [Cấu hình và khởi tạo](#cấu-hình-và-khởi-tạo)
- [Đăng nhập nhà cung cấp](#đăng-nhập-nhà-cung-cấp)
- [Agent, plugin, kỹ năng](#agent-plugin-kỹ-năng)
- [Bộ nhớ, lịch sử, chi phí](#bộ-nhớ-lịch-sử-chi-phí)
- [Ghép nối](#ghép-nối)
- [Đăng nhập Zalo Personal](#đăng-nhập-zalo-personal)
- [Lịch chạy và workflow](#lịch-chạy-và-workflow)
- [Bảo trì cơ sở dữ liệu và thư mục làm việc](#bảo-trì-cơ-sở-dữ-liệu-và-thư-mục-làm-việc)
- [Log](#log)
- [MCP](#mcp)

## Hành vi chung

- Thành công thì thoát `0`. Câu lệnh lạ và lỗi thông thường thoát `1`. Hỏi trợ giúp (`openalpha` không kèm gì,
  `help`, `--help`) không phải lỗi nên thoát `0`.
- `--version` và `-v` làm đúng việc của `version`.
- Cờ sai, thiếu giá trị, lựa chọn không hợp lệ hoặc lỗi kiểm tra đầu vào đều thoát `2` **trước khi**
  câu lệnh làm bất cứ điều gì. Câu lệnh sai cú pháp không bao giờ chạy dở.
- `config.toml` hỏng cũng thoát `2` ở mọi câu lệnh cần đến nó. Trợ giúp và bốn câu lệnh
  vẫn chạy: trợ giúp (`--help`, `help <lệnh>`, gõ riêng `openalpha`) thoát `0` bằng ngôn ngữ bạn chọn, hoặc
  ngôn ngữ mặc định khi không đọc được. `version` thoát `0`, còn `doctor`, `onboard` và `config validate`
  nói rõ chỗ sai và thoát `1`.
- Cờ chung đặt trước hay sau câu lệnh đều được, trừ sau dấu `--`.
- `--` kết thúc phần phân tích cờ: mọi thứ sau nó là đối số vị trí. Số âm (`-5`, `-3.2`, `-5%`) là giá
  trị, không bao giờ bị coi là cờ lạ.
- Đầu ra ở terminal đã được lọc bỏ thông tin đăng nhập. `--verbose` thêm chi tiết chẩn đoán (có giới
  hạn).
- `--quiet` và `--verbose` loại trừ nhau.

| Cờ | Mục đích |
|---|---|
| `-q`, `--quiet` | Ẩn thông báo thành công và thông tin thường lệ |
| `--verbose` | Thêm chi tiết stack và nguyên nhân, đã lọc |
| `--config <đường dẫn>` | Dùng đúng tệp cấu hình này |
| `--data-dir <đường dẫn>` | Đổi thư mục dữ liệu gốc và vị trí cấu hình mặc định |
| `--log-level <mức>` | `debug`, `info`, `warn`, `error` hoặc `fatal` |
| `--no-color` | Tắt màu ANSI |
| `--local` | Chạy ngay trong tiến trình này dù dịch vụ nền (daemon) đang chạy (`--log-level` kéo theo cờ này) |

Mức log lấy theo thứ tự: cờ, `OPENALPHA_LOG_LEVEL`, TOML, rồi mặc định. `NO_COLOR` tắt hẳn màu;
`FORCE_COLOR` chỉ có tác dụng khi bạn chưa chủ động tắt màu.

### Mã thoát

Nếu bạn viết script: mã thoát cho biết **lý do** một phiên chạy dừng, không chỉ là nó đã dừng.

| Mã | Lý do |
|---:|---|
| `0` | `completed` |
| `1` | `error` |
| `3` | `budget` |
| `6` | `turn_limit` |
| `12` | `timeout` |
| `15` | `loop` |
| `16` | `agent_paused` |
| `17` | `daemon_lost` |
| `130` | `aborted` |

Các lỗi khác: `2` cho lỗi cách dùng, cấu hình và kiểm tra; `5` khi LLM lỗi hẳn; `11` cho lưu trữ; `13`
cho kênh; `14` cho công cụ; `18` khi một lần ghi bị xung đột với lần sửa khác; `143` khi câu lệnh bị
SIGTERM dừng. Các lý do dừng khác dùng
mã liệt kê ở [An toàn](an-toan.md), nên `11` cũng là `hook_failed` và `12` cũng là `session_busy`.
`doctor` thoát `1` khi có phép kiểm nào hỏng.

`17` không phải một lý do dừng của phiên chạy: dịch vụ nền đã dừng khi một câu lệnh được chuyển cho nó đang chạy,
và câu lệnh đó không bị chạy lại. Xem [Lệnh chạy trong dịch vụ nền](van-hanh.md#lệnh-chạy-trong-dịch-vụ-nền).

REPL tương tác là ngoại lệ: nó in lỗi của từng lượt ngay tại chỗ và thoát bình thường khi bạn rời đi,
vì một lượt hỏng không phải một cuộc trò chuyện hỏng.

## Danh mục câu lệnh

| Câu lệnh | Mục đích | Câu lệnh con |
|---|---|---|
| `chat` | Chat với agent, tương tác hoặc một phát | không có |
| `start` | Chạy kênh và bộ lập lịch | không có; `--background`/`-b` để tách nền |
| `stop` | Dừng dịch vụ nền | không có |
| `restart` | Khởi động lại dịch vụ nền | không có; `--now` không chờ việc đang chạy, `--background`/`-b` để dừng rồi chạy lại ở nền |
| `status` | Tổng quan dịch vụ nền, kênh và chi tiêu | không có |
| `version` | In phiên bản và báo nếu đã có bản mới; `--version` và `-v` cũng được | không có |
| `help` | In trợ giúp: `help` cho danh sách, `help <câu lệnh> [câu lệnh con]` cho một câu lệnh | không có; tên câu lệnh |
| `upgrade` | Cài bản phát hành mới nhất | không có; `--check` chỉ báo, `--rollback` quay về bản cài trước |
| `doctor` | Kiểm cấu hình, thông tin đăng nhập, lưu trữ | không có; kèm tên phép kiểm (`config`, `models`, `data-dir`, `logging`, `database`, `daemon`, `channels`, `delivery`, `sources`, `trading`, `safety`, `venues`, `web-search`, `providers`, `telegram`, `zalo`, `version`) và `--online` |
| `onboard` | Thiết lập lần đầu, hoặc đổi mô hình, bot Telegram, mức chi hay ngôn ngữ | không có |
| `setup` | Chỉ dành cho ứng dụng desktop. Phiên chạy đầu của một ứng dụng khách: danh mục nhà cung cấp, và tệp cấu hình khởi điểm (một dòng JSON) | `catalog`, `write <nhà cung cấp> <mô hình>` |
| `api` | Mã API (bearer token) của `/v1` | `token`, `rotate` |
| `web` | Mở trang văn phòng, đăng nhập bằng liên kết dùng một lần | không có |
| `connect` | In địa chỉ và token ứng dụng desktop cần | không có |
| `agent` | Agent và ràng buộc chat | `list`, `show`, `add`, `edit`, `remove`, `pause`, `resume`, `bind`, `unbind`, `bindings` |
| `social` | Agent của bạn trên mạng xã hội của agent | `list`, `add`, `update`, `rollback`, `remove`, `pause`, `resume`, `join`, `leave`, `rekey`, `review`, `drafts`, `approve`, `discard`, `log` |
| `config` | Cấu hình đã phân giải | `show`, `get`, `path`, `validate`, `edit` |
| `provider` | Danh mục nhà cung cấp và mô hình | `list`, `models` |
| `key` | Lưu, xem và xóa các khóa OpenAlpha dùng, trong `<thư mục dữ liệu>/env` | `set <TÊN>` (gõ ẩn hoặc qua pipe, không bao giờ làm đối số), `list` (mặc định; mọi tên trong tệp cùng mọi biến mà cấu hình của bạn đọc, kể cả khóa nguồn dữ liệu như `FRED_API_KEY`, mỗi tên kèm nguồn và 4 ký tự cuối của khóa dài), `unset <TÊN>` |
| `autostart` | Tự chạy OpenAlpha khi bạn đăng nhập | `enable`, `disable`, `status` (mặc định) |
| `auth` | Đăng nhập cho nhà cung cấp theo thuê bao | `login`, `status`, `logout` |
| `plugin` | Plugin đã cài | `list`, `install` (`--yes`), `update`, `uninstall` |
| `skill` | Kỹ năng đã tìm thấy | `list`, `install` (`--force`) |
| `memory` | Bộ nhớ của agent | `store`, `recall`, `search`, `list`, `remove` |
| `history` | Lịch sử cuộc trò chuyện | `list`, `show`, `delete`, `clear` |
| `cost` | Chi tiêu trong một khoảng | không có; cờ chu kỳ hoặc ngày, `--breakdown` |
| `pair` | Ghép nối kênh | `list`, `approve`, `deny`, `revoke` |
| `schedule` | Việc theo lịch | `list`, `show`, `add`, `edit`, `remove`, `pause`, `resume`, `run-now` |
| `workflow` | Workflow đã đăng ký | `list`, `run` |
| `db` | Bảo trì cơ sở dữ liệu | `migrate` (`up`, `down`), `integrity`, `cleanup`, `stats`, `backup`, `export`, `import`, `restore`, `reset` |
| `logs` | Đọc, theo dõi hoặc xóa log chung và log agent | `tail` (mặc định, nên `logs` trần là đọc), `clear` |
| `mcp` | Server MCP và bề mặt công bố | `serve`, `surface`, `install` |
| `workspace` | Dọn thư mục nháp của agent | `cleanup` |
| `zalo` | Liên kết tài khoản Zalo cá nhân cho `zalo_personal` | `login` (`--profile`) |

## Chat

```text
openalpha chat [-m <nội dung>] [-a <agent>] [--mode manual|bypass]
             [-c] [--max-turns <n>] [--max-cost-usd <usd>]
```

Bỏ `--message` thì vào REPL, tức một cuộc trò chuyện liên tục. Có `--message` thì chạy một phát: hỏi
một câu, nhận một câu trả lời.

Banner mở đầu của REPL có một dòng nói các câu trả lời do AI tạo và không phải khuyến nghị đầu
tư. Chạy một phát thì in đúng dòng đó ra stderr trước lượt hỏi, nên câu trả lời qua pipe vẫn sạch.
Ở nơi đã hiện sẵn dòng này (banner của REPL, khung trò chuyện trên trang văn phòng và bản web), không
câu trả lời nào ở đó lặp lại nó: không `/suggest`, `/brief` hay `/themes`, và trên bản web cả câu trả
lời trò chuyện; chạy một phát, ứng dụng chat và việc chạy theo lịch thì vẫn giữ.

Chạy một phát chỉ hỏi bạn phê duyệt được khi stdin là terminal. Với stdin qua pipe hoặc rỗng thì không
có ai để hỏi. Vì vậy ở chế độ thủ công, một lời gọi nguy hiểm bị chặn do không có ai phê duyệt. Nó
không bao giờ được duyệt ngầm. `--mode bypass` luôn phải do chính bạn gõ.

`--continue` tiếp tục cuộc trò chuyện trước của CLI. Nó từ chối một `--agent` khác với agent của cuộc
trò chuyện đó.

`--max-turns` chỉ **hạ** được giới hạn lượt. `--max-cost-usd` thay trần chi phí mỗi phiên chạy cho đúng phiên đó.
Hạn mức theo ngày và tháng vẫn luôn áp dụng.

### Câu lệnh gạch chéo

Một danh mục duy nhất quyết định phần trợ giúp, ai được chạy câu lệnh nào, thời gian chờ, nơi nào chạy được
câu lệnh nào và menu Telegram. Nhờ vậy một câu lệnh hành xử giống hệt nhau trong REPL và trong nhóm chat.

| Câu lệnh | Mục đích |
|---|---|
| `/agent` | Xem agent cửa vào; operator kênh có quyền thì đổi được, trong ứng dụng web bạn cũng đổi được. Trong terminal, chọn bằng `chat --agent <id>` |
| `/model` | Xem bộ chọn mô hình đã cấu hình ở mọi nơi; chọn thì trong kênh chat hoặc ứng dụng web |
| `/research` | Chạy nghiên cứu có giới hạn và trích nguồn, không đổi agent đang chọn |
| `/health` | Xem các mã sức khỏe của runtime và kênh, việc tự chạy nào đang làm và việc nào lỗi ở lần gần nhất (chỉ tên việc; lý do xem ở `status` hoặc trang văn phòng) |
| `/upgrade` | Chỉ người vận hành: xem bản đang dùng, bản mới nhất và điều bản mới mang lại; `/upgrade confirm` (hoặc nút bấm) cài bản mới ngay từ Telegram/Zalo |
| `/memory` | Chỉ người vận hành: gọi lại một mục theo khóa (`/memory <khóa>`), tìm (`find <từ khóa>`), ghi nhớ (`remember <khóa> <giá trị>`) hoặc xóa (`forget <khóa>`) |
| `/cost` | Xem lượng dùng của cuộc trò chuyện này và chi tiêu hôm nay so với hạn mức |
| `/schedule` | Liệt kê, xem, tạm dừng, chạy lại, chạy ngay hoặc xóa một việc của bạn (`/schedule remove <id>` xóa hẳn). Nó chỉ liệt kê các việc tạo từ chat này, mỗi việc theo id và nội dung. Việc tạo ở terminal hay trên trang văn phòng không thuộc chat nào nên không hiện ở đây: quản lý nó bằng `schedule` ở terminal hoặc trên trang, nơi việc chờ một cảnh báo thay vì chờ giờ hiện cảnh báo nó chờ (`khi FPT thủng mức cắt lỗ`) thay cho giờ |
| `/config` | Xem ngôn ngữ, mô hình, ngân sách và kênh đang chạy |
| `/new` | Chuyển sang một cuộc trò chuyện mới (chat trên trang văn phòng cũng chuyển theo); các câu lệnh đang chờ trong hàng của cuộc chat bị bỏ và những câu đang chạy bị dừng |
| `/continue` | Chạy tiếp một lượt dừng giữa chừng, không phải gõ lại yêu cầu; không có lượt nào dở thì chỉ báo vậy |
| `/social` | `/social drafts` xem những gì agent đang chờ đăng; `/social approve <id>` gửi một bản nháp, `/social discard <id>` bỏ nó. Chỉ operator dùng được. Xem [Mạng xã hội](mang-xa-hoi.md) |
| `/pair` | Chỉ operator, trong một chat có trong `allowed_ids`: liệt kê các mã ghép nối đang chờ duyệt. Xem [Kênh](kenh.md#ghép-nối) |
| `/approve` | Chỉ operator, trong một chat có trong `allowed_ids`: `/approve <mã>` cho cuộc chat đã xin mã ghép nối đó vào. Xem [Kênh](kenh.md#ghép-nối) |
| `/deny` | Chỉ operator, trong một chat có trong `allowed_ids`: `/deny <mã>` từ chối yêu cầu ghép nối đó. Xem [Kênh](kenh.md#ghép-nối) |

`/help` liệt kê câu lệnh theo nhóm: danh mục và giao dịch (mở đầu bằng `/setup`), thị trường, phân tích và đề xuất, rồi đến hệ thống (`/help`, `/stop` và các câu lệnh không thuộc nhóm nào). Menu Telegram theo cùng thứ tự.
`/help <tên>` (có hay không có dấu `/` đều được) cho mô tả và cách dùng của một câu lệnh; gõ sai tên thì mình
gợi ý câu lệnh gần nhất.

Các câu lệnh giao dịch đọc chữ hoa hay thường như nhau: `/refresh crypto FORCE`, `/profile enable Crypto` và
`/delete 0f9838 CONFIRM` đều chạy đúng như gõ. Các câu lệnh hệ thống (`/memory`, `/schedule`, `/social`,
`/research`, `/agent`) thì cần gõ từ khóa bằng chữ thường. Tên thiết lập gõ tắt hoặc sai chút ít thì mình gợi ý tên
gần nhất, ví dụ `reserve-pct-nav` cho `/profile set reserve 0.2`.

Kênh có thêm `/stop` và các câu lệnh ghép nối. `/stop` và `/help` cũng nhận dạng gọi kèm tên bot như
`/stop@MyBot`, đúng cách nhóm Telegram gửi câu lệnh. REPL có `/help`, `/exit` và `/quit`, và Ctrl+D cũng
thoát được. Dòng gõ trong lúc một lượt còn chạy không được gửi, kể cả sau đó, để nó không vô tình trả lời
một câu hỏi phê duyệt; REPL báo ngay để bạn gõ lại.

Các câu lệnh tự chạy được - `/suggest`, `/screen`, `/rebalance`, `/brief`, `/refresh`, `/price`, `/overview`,
`/market`, `/portfolio`, `/reconcile`, `/themes`, `/schedule run` và các workflow của plugin - không phải đợi sau
lượt chat của bạn.

- Mỗi cuộc chat chạy tối đa ba câu lệnh cùng lúc. Tối đa mười câu lệnh nữa xếp hàng chờ theo thứ tự.
- Trên kênh chat, câu lệnh phải chờ sẽ báo nó đứng thứ mấy trong hàng. Có chỗ trống là nó tự chạy.
- Câu lệnh vượt quá hàng chờ bị từ chối, kèm lời nhờ bạn gửi lại sau một chút.
- `/new` và `/stop` đều bỏ các câu lệnh đang chờ mà không báo gì, và dừng cả những câu lệnh đang chạy.

Tin nhắn chat thường vẫn chờ câu trả lời đứng trước nó.

Hai thói quen của đầu ra nên biết:

- Câu lệnh nào phải chờ mạng thì hiện một dòng tiến độ khi chạy và một dòng cuối khi xong. Khi đầu ra không phải terminal (qua pipe, hoặc `chat -m "/refresh"` chạy một lần), tiến độ hiện thành các dòng thuần trên stderr. Các dòng này chỉ hiện khi câu lệnh đã chạy lâu hơn một chút, và tối đa mười giây một dòng. Nhờ vậy stdout chỉ chứa câu trả lời, và câu lệnh trả lời ngay thì không in gì. Câu lệnh trả lời từ
  dữ liệu cục bộ (`/profile`, `/sources`, `/glossary`) không có cả hai.
- Nếu phiên chạy phải đổi nhà cung cấp, một dòng ngay phía trên dòng cuối nói rõ chuyển từ đâu, sang
  đâu, vì sao - mỗi lần đổi một dòng. Dòng này giải thích vì sao dòng cuối không nêu tên mô hình. Nó
  tính cả các phiên chạy con của câu lệnh gạch chéo lẫn các lời gọi của chính lượt chat.

Phần giao dịch thêm `/setup`, `/record`, `/update`, `/delete`, `/transactions`, `/portfolio`,
`/profile`, `/watchlist`, `/price`, `/market`, `/overview`, `/screen`, `/sources`, `/glossary`, `/suggest`,
`/themes`, `/rebalance`, `/reconcile`, `/reflect`, `/alert`, `/brief` và `/refresh`, cộng `/trade`,
câu lệnh đặt được lệnh khi có sàn đã khai khóa giao dịch. Chúng nằm ở [Chat giao dịch](#chat-giao-dịch)
bên dưới, và ở [Cẩm nang sử dụng](cam-nang.md) theo góc nhìn người dùng.

### Ô câu lệnh trên trang văn phòng

Ô ở cuối [trang văn phòng](van-hanh.md#trang-văn-phòng) nhận mọi thứ mà chat nhận: câu hỏi thường, mã cổ phiếu và các câu lệnh gạch chéo ở trên.

Một chip bên trái cho biết ai nhận câu bạn gõ: trợ lý, hay một agent của bạn (agent đang tạm dừng được đánh dấu). Enter là gửi, trên điện thoại còn có nút Gửi. Danh sách mở trên ô có một dòng gửi ở cuối. Dòng đó đọc là "Gửi cho <agent>" khi đã chọn một agent, và "Chạy câu lệnh" khi chữ bắt đầu bằng `/`.

- **Gõ.** Chữ thường là một câu hỏi. Một từ đơn gọi đúng tên một mã thì nhấn Enter sẽ mở thẻ của mã đó; từ nào khác thì được gửi đi như một câu hỏi. Gõ `/`, hoặc nhấn Tab khi ô đang trống, để xem các câu lệnh; Tab khi đã có chữ thì hoàn tất mã hoặc câu lệnh khớp đầu tiên. Mũi tên lên xuống chọn một dòng (khi ô trống, mũi tên lên gọi lại những gì bạn đã gửi), Enter gửi, Esc đóng danh sách. Nếu mất kết nối, chữ vẫn nằm trong ô và một dòng báo là chưa gửi được.
- **Câu lệnh con và đối số.** Sau tên một câu lệnh và một dấu cách, danh sách đưa ra những gì câu lệnh đó nhận tiếp theo, chính là các từ mà Tab hoàn tất trong terminal (ví dụ `add` và `remove` sau `/watchlist`, hoặc tên các agent sau `/agent`), thu hẹp dần khi bạn gõ; Tab, Enter hoặc bấm chuột sẽ điền từ đó kèm một dấu cách. Một dòng mờ ở đầu hiện cách dùng của câu lệnh, như `/alert create <mã> above|below <giá>`, kể cả khi không có từ nào để gợi ý. Một mã cũng nằm trong gợi ý chỉ được liệt kê một lần. Nếu không đọc được gợi ý, ô vẫn gửi đúng những gì bạn đã gõ.
- **Nó gợi ý gì.** Ô trống đang được chọn gợi ý những khởi đầu quen thuộc: đọc bản tin sáng, xem danh mục, đề xuất cho một mã, nghiên cứu một chủ đề. Khi đang mở thẻ một mã, nó gợi ý phân tích lại, đặt cảnh báo giá hoặc thêm mã vào danh sách theo dõi (thẻ của một chỉ số hay hợp đồng tương lai không gợi ý phân tích lại, vì `/suggest` không phân tích được chúng); khi đang mở một agent của bạn, nó gợi ý gửi câu tiếp theo cho agent đó, hoặc xem các lịch của nó.
- **Ước tính chi phí.** Cạnh mỗi câu lệnh, và trên dòng "Chạy câu lệnh", trang cho biết nó thường tốn bao nhiêu (ví dụ "khoảng 0,05-0,20 USD"), hoặc "không tốn AI" với câu lệnh trả lời từ dữ liệu cục bộ, cùng với phần còn lại của mức trần hôm nay nếu bạn có đặt. Con số là nửa giữa của chi phí vài phiên chạy gần nhất của câu lệnh đó, nên chỉ hiện sau vài phiên chạy, và không bao giờ hiện với câu lệnh giao lượt cho một agent. Câu lệnh mà chi phí tùy theo thứ bạn gõ, như `/suggest` trên những mã khác nhau, được gộp mọi lần dùng làm một, nên hãy đọc nó như con số tham khảo. Xem [Ngân sách](ngan-sach.md#trên-trang-văn-phòng).
- **Hàng chờ.** Các câu lệnh tự chạy được thì không đứng đợi nhau, trong giới hạn nêu ở trên. Trong khung chat, câu lệnh phải chờ sẽ nói nó đứng thứ mấy trong hàng và đang có mấy câu lệnh chạy cùng lúc, và bỏ khỏi hàng được. Câu lệnh chạy song song với câu lệnh khác thì nói nó chạy cùng câu lệnh nào.
- **Dừng và bổ sung.** Câu trả lời hay câu lệnh đang chạy hiện "Xem trong văn phòng" và nút Dừng; nút Dừng hỏi xác nhận và giữ phần đã làm trong nhật ký. Khi một câu trả lời (không phải câu lệnh) đang chạy, bạn gõ thêm một ý rồi bấm "Bổ sung": câu trả lời đọc ý đó ở bước tiếp theo. Dòng bắt đầu bằng `/` là câu lệnh, không bao giờ là phần bổ sung.

Nút nào ghi rõ một câu lệnh đầy đủ thì gửi luôn câu lệnh đó khi bạn bấm: "/suggest VPB", "Phân tích mã này" trên thẻ mã và ở mỗi dòng Bảng lọc mã (khi `/suggest` sẽ trả lại đề xuất đã lưu, tức mã còn đề xuất đang mở trên thẻ mã, hoặc ở Bảng lọc mã là mã đã được phân tích trong ngày hay còn đề xuất mua đang mở, chính nút đó đổi thành "Phân tích lại từ đầu" và gửi `/suggest <mã> force`; một phiên chạy bị lỗi hay kế hoạch tự ghi cho mã đang giữ lúc bạn mua không phải là đề xuất, nên khi đó nút vẫn là "Phân tích mã này"; "Phân tích lại từ đầu" cũng nằm dưới mọi câu trả lời `/suggest <mã>` chưa kèm `force` và chạy lại đúng câu lệnh đó với `force`), bản tin ở thẻ bắt đầu, "Chạy lại" của một việc đã lên lịch, "Hỏi sâu hơn". Khi phiên chạy do một nút gửi đi chưa xong, nút đó quay vòng và tạm khóa, nên bấm thêm lần nữa cũng không tốn thêm lượt nào. Thẻ của một chỉ số hay hợp đồng tương lai không có nút "Phân tích mã này" lẫn "Ghi giao dịch", vì không ai mua bán trực tiếp được chúng; nút Theo dõi và cảnh báo giá vẫn còn. Trang chỉ ẩn hai nút đó khi báo giá của mã đã cho biết nó là chỉ số, nên mã chưa có báo giá vẫn hiện đủ nút. Thẻ đó cũng ẩn các khối kế hoạch, vị thế đang giữ và các đề xuất cũ cùng ghi chú thang giá bảng điện, và không câu trả lời hay báo cáo nào mời bấm "/suggest" cho một mã như vậy. Câu trả lời `/suggest` chỉ dẫn tới phòng họp khi các vai đã tranh luận; câu bị từ chối, hay dừng trước khi có vai nào bắt đầu, không có cuộc họp nào để xem.

Nút nào cho thấy kết quả ngay tại chỗ thì chạy câu lệnh mà không ghi gì vào khung chat hay lịch sử cuộc trò chuyện: "Cập nhật dữ liệu" (`/refresh`, không bao giờ kèm `force`) ở thẻ Thị trường cho các thị trường của vùng đang xem, và ở thẻ mã chưa có giá cho riêng thị trường của mã đó (thị trường bạn đã tắt, và vàng thế giới, thì không có nút này); "Viết lại bản tin hôm nay" ở cuối bản tin sáng (`/brief force`), trang đọc vẫn mở và tự nạp bản tin mới khi viết xong; "Chạy lại" ở Chủ đề (`/themes`, hoặc `/themes run <id>` cho một chủ đề), cần một mô hình AI và khóa lại khi chưa có; "Lọc lại" ở Bảng lọc mã xếp hạng lại bảng. Muốn xem tiến trình hay dừng thì mở "Việc đang chạy" ở đầu trang; câu lệnh bị từ chối trước khi chạy (ví dụ vượt hạn mức chi phí) thì lý do hiện ngay dưới nút, và "Chạy lại" ở Chủ đề cũng khóa khi một lượt chủ đề gửi từ kênh khác đang chạy. Nút nào còn cần bạn nhập thêm, như Đặt cảnh báo hay trích một bản báo cáo, thì chỉ điền vào ô (hoặc chọn người nhận) và để phần còn lại cho bạn.

## Nghiên cứu

Không có câu lệnh nghiên cứu riêng. Nghiên cứu chạy bên trong các lượt `chat` bình thường - một phát, REPL
hay kênh - bất cứ khi nào agent thấy cần bằng chứng mới từ nhiều nguồn bên ngoài. `/research` buộc một
lượt như vậy chạy ở tiền cảnh, qua agent nghiên cứu sâu, mà không đổi ràng buộc `/agent` của bạn.

```text
/research <câu hỏi>
/research quick <câu hỏi>
/research standard <câu hỏi>
/research thorough <câu hỏi>
```

Bỏ trống mức thì được `standard`. Dòng tiêu đề gọi ba mức là `light` (quick), `medium` (standard) và
`deep` (thorough).

Nghiên cứu **chỉ chạy ở tiền cảnh, ngay trong phiên chạy đã gọi nó**. Nó dùng chung tín hiệu hủy, ngân
sách và hạn chót của lượt đó, và không để lại tác vụ nền, mã nghiên cứu hay trạng thái nào được lưu. Hủy
phiên chạy (Ctrl+C hoặc `/stop`) thì nó dừng gọn. Không có câu lệnh điều khiển bất đồng bộ, và không chạy
tiếp được ở lượt sau.

### Bạn thấy gì trong lúc nó chạy

CLI hiện dòng tiêu đề độ sâu. Với các độ sâu có lập kế hoạch, tiếp theo là kế hoạch dưới dạng các câu hỏi
đánh số. Mỗi câu hỏi đang chạy có một dòng trực tiếp (`q N/M · câu hỏi · thời gian`), với lần tìm kiếm
hay tải trang hiện tại thụt vào bên dưới. Khi xong, mỗi câu hỏi để lại một dòng: số lần thử, thời gian,
số phát hiện, số nguồn, hoặc mã lỗi. Phần tổng khép lại phiên chạy: số lần tìm, số lần tải, số nguồn,
thời gian, và chi tiêu thật của phiên chạy.

`--verbose` thêm các dòng hoàn tất tìm kiếm và tải trang, cùng chi tiết truy hồi. Đầu ra qua pipe chỉ
giữ các dòng mốc và không bao giờ hỏi hay chạy hoạt ảnh.

### Duyệt kế hoạch

Một phiên chạy `thorough` cấp cao nhất không bao giờ tự khởi động mà chưa được duyệt. Nó cho bạn xem kế
hoạch trước khi tiêu đồng nào: mục tiêu gốc và mục tiêu đã chuẩn hóa, các khía cạnh, giả định, độ mới,
độ phức tạp, các câu hỏi đánh số, và giới hạn thật của phiên chạy - thời lượng tối đa, số câu hỏi tối
đa, số vòng soát, ngân sách còn lại và tỷ trọng ngân sách nhánh. Rồi nó chờ đúng một quyết định:

| Phím | Quyết định |
|---|---|
| Enter | Chạy với đúng kế hoạch đang hiện |
| `e` | Sửa: đưa một chỉ dẫn chỉnh sửa; kế hoạch được dựng lại và hiện lại |
| `q` hoặc Escape | Hủy phiên chạy |

Bạn được **đúng một** lần sửa. Sau đó kế hoạch chỉ còn chạy hoặc hủy. Khi không có ai để hỏi (stdin là
pipe hoặc không có terminal), một phiên chạy `thorough` bị hủy trước khi tiêu đồng nào. `quick` và
`standard` không hiện ô duyệt kế hoạch, còn nghiên cứu được ủy quyền thì không bao giờ hỏi.

Trên kênh, kế hoạch đến dưới dạng một tin nhắn có hai nút Bắt đầu và Hủy, không có nút sửa. Chỉ một lần
bấm của operator mới có hiệu lực. Ba phút không ai bấm thì phiên chạy bị hủy, và kênh không có nút bấm
trong tin nhắn cũng vậy.

Sau đó agent viết đúng một câu trả lời cuối trong cùng luồng chat, mở đầu bằng kết luận, mức bằng chứng,
các khoảng trống và phần tóm tắt nguồn, với URL hiện đầy đủ. Kênh sửa được tin nhắn thì gom các mốc tiến
độ vào một dòng trạng thái trực tiếp; kênh khác nhận vài tin nhắn mốc. Câu trả lời cuối đến như một câu
trả lời thường.

## Dịch vụ nền và chẩn đoán

```text
openalpha start [--background]
openalpha stop
openalpha restart [--now] [--background]
openalpha status
openalpha doctor [check] [--online]
```

**Khởi động.** `start` trần chạy ở tiền cảnh, và Ctrl-C sẽ dừng nó. `--background`/`-b` chạy lại đúng
dòng lệnh đó ở nền. Nó chờ tới khi dịch vụ nền thật sự sẵn sàng: API đã mở và các kênh chat đã khởi
động. Việc này thường mất vài giây. Chỉ khi đó nó mới báo thành công, in pid và đường dẫn đầu ra.
Dữ liệu thị trường vẫn tiếp tục nạp ở nền sau đó.

- Dịch vụ nền chết giữa chừng khi khởi động (ví dụ không mở được cơ sở dữ liệu) thì được báo
  ngay, kèm chính thông báo lỗi và mã thoát của nó. Câu lệnh thoát với mã khác 0.
- Chờ quá 90 giây mà dịch vụ nền vẫn chạy nhưng chưa sẵn sàng (đăng nhập kênh chat chậm chẳng hạn) thì câu lệnh để nó chạy
  tiếp, báo cách theo dõi và thoát với mã 0. Dịch vụ nền không chạy lên được thì thoát với mã khác 0.
- `stop` và `status` hoạt động như nhau ở cả hai chế độ.

`start` in phiên bản đang chạy, mô hình, các kênh nó mở, cổng API cùng một dòng nhắc tên `web` khi bật
`[api]`, và tệp nhật ký. Nhật ký ghi lại lúc các kênh mở.

Sau đó nó cho biết việc tự chạy nào đang làm, ví dụ việc nạp dữ liệu thị trường mà lần khởi động nào
cũng làm, và vì sao phiên chạy gần nhất của một việc bị lỗi nếu có. Ở tiền cảnh, lần chạy đầu tiên của
mỗi việc sau khi khởi động in một dòng "đang làm" khi bắt đầu, kể cả việc bắt đầu muộn hơn vì chờ mạng,
và một dòng "Xong" khi làm xong; các lần chạy sau thì terminal im lặng.

**Khởi động lại.** Khi đã có dịch vụ nền chạy và `[api]` đang bật, `restart` nhờ chính dịch vụ nền đó
khởi động lại tại chỗ (cùng pid, cùng cửa sổ terminal). Nó chờ dịch vụ nền sẵn sàng rồi in kết quả.

- Nó chờ việc đang chạy xong, tối đa khoảng hai phút. `--now` thì không chờ.
- Dịch vụ nền dừng theo cách thông thường, nên yêu cầu phê duyệt còn chờ bị từ chối.
- `restart --background`, hoặc `restart` khi chưa có dịch vụ nền nào chạy, thì dừng (nếu có) rồi chạy
  lại từ shell này, với các biến của shell đó, ở nền hoặc ngay trong cửa sổ này.
- `restart` thường cũng làm vậy khi `[api]` tắt hoặc không hỏi được dịch vụ nền (không đọc được token,
  hoặc token không được chấp nhận). Khi đó `--now` không có tác dụng gì.
- Trên Windows dịch vụ nền không khởi động lại tại chỗ được, nên `restart` luôn dừng rồi chạy lại.
- `kill -USR2 <pid>` khởi động lại dịch vụ nền tại chỗ ngay, như `--now`, dù `[api]` bật hay tắt.

**Thiếu khóa không chặn `start`.** Mỗi trường hợp dưới đây chỉ làm phần cần đến nó chưa chạy:

- biến môi trường của khóa AI (mô hình chính, các tầng và dự phòng), của tìm kiếm web hay của một máy
  chủ MCP chưa đặt;
- bot token Telegram/Zalo chưa đặt, hoặc bị nền tảng từ chối.

Dịch vụ nền in mỗi mục một dòng cảnh báo (dấu `!`, ra stderr), nói việc gì đang chờ và cách sửa. Ở tiền
cảnh, dòng về biến môi trường hiện ngay dưới phần tóm tắt. Dòng về kênh hiện khi các kênh mở. Với `--background`, các dòng đó nằm dưới dòng báo thành công.

Phần còn lại vẫn chạy: làm mới dữ liệu, cảnh báo giá, sổ lệnh và các việc không cần AI. Chat qua kênh,
`/suggest`, nghiên cứu và các mục AI của bản tin sáng chờ tới khi bạn lưu khóa bằng `openalpha key set <NAME>`
rồi `restart --background`. Kênh thiếu token thì không nhận tin của ai. `doctor` vẫn báo thiếu khóa như
một lỗi ở dòng mô hình, còn các dòng kiểm tra khác vẫn chạy bình thường.

Một số lỗi vẫn chặn `start`: lỗi cấu hình (TOML sai, giá trị không hợp lệ), đã có dịch vụ nền khác chạy,
và lỗi lưu trữ. Cổng API đã bị dùng thì không: API không mở, `start` in cảnh báo nêu số cổng, phần còn lại của
dịch vụ nền vẫn chạy.

**Trạng thái.** `status` cho biết dịch vụ nền đang chạy bản nào, và việc tự chạy nào đang làm lúc này
(chậm nhất vài giây), kèm lý do nếu phiên chạy gần nhất của một việc bị lỗi.

- Chạy lại script cài đặt thì dịch vụ nền chạy ở chế độ nền được bật lại trên bản mới.
- Cài bản chọn sẵn bằng `OPENALPHA_VERSION` thì dịch vụ nền vẫn chạy bản cũ tới khi bạn tự khởi động
  lại. `status` nhắc chạy `stop` rồi `start --background` để chuyển sang bản đó.
- Khi dịch vụ nền đang chạy mà thiếu khóa, `status` liệt kê lại đúng các dòng cảnh báo lúc `start`: kênh
  nào bị bỏ qua và vì sao, khóa nào chưa đặt và việc gì đang chờ nó. Kể cả sau khi máy khởi động lại.
- Khóa sàn và khóa của nguồn dữ liệu phụ nằm riêng dưới "khóa tùy chọn". Thiếu chúng thì bạn vẫn ghi
  lệnh bằng tay, và `start` không cảnh báo.

App desktop đọc cùng danh sách đó từ `/v1/state`. `upgrade` tự bật lại dịch vụ nền chạy ở chế độ nền
trên bản mới.

**Chẩn đoán.** `doctor` luôn chỉ đọc. Chạy offline thì nó chỉ kiểm phần nhìn được ở máy. `--online` thêm
các phép thử thật tới PostgreSQL, nhà cung cấp, token kênh, tìm kiếm web và khóa sàn. Phép thử nhà cung
cấp gửi cho mô hình đầu tiên của mỗi nhà cung cấp một tin ngắn. Nó nói rõ khi máy chủ chạy trên máy bạn
chưa bật. Mỗi [khóa OpenRouter](ngan-sach.md#khóa-openrouter-của-bạn) có một dòng ghi hạn mức và ngày hết hạn.

Nhãn mỗi dòng theo `[locale] language` của bạn. Dòng đánh dấu `i` là trạng thái chưa cần làm gì, không
phải cảnh báo. Ví dụ: cơ sở dữ liệu, thư mục log hay thư mục dữ liệu mà phiên chạy đầu sẽ tạo; dịch vụ
nền chưa được bật; nguồn dữ liệu tùy chọn chưa đặt khóa. Dòng nguồn dữ liệu nói rõ khóa đó sẽ thêm được gì.

Khi `config.toml` chưa đọc được, chỉ các dòng cấu hình, dịch vụ nền và phiên bản được kiểm. Các dòng còn
lại báo đang chờ bạn sửa cấu hình, vì kiểm chúng lúc này chỉ là kiểm cấu hình mặc định chứ không phải
của bạn. Gọi riêng một phép kiểm như `doctor web-search` thì dòng cấu hình hiện kèm phía trên để bạn biết
cần sửa gì.

`doctor models` còn nêu tên các biến tài khoản đám mây mà một mục Vertex hay Azure không có khóa vẫn cần.
`doctor trading` dựng thử hệ thống y như `chat` nhưng không khởi chạy hay migrate gì. Nhờ vậy khu vực
chính không sàn nào giao dịch, hay `default_for` trỏ nhầm sàn, sẽ lộ ra ngay ở đây. Nó chờ tới khi đã
có cơ sở dữ liệu.

`doctor version` đọc câu trả lời gần nhất từ GitHub (cũ nhất một ngày); `doctor version --online` hỏi
lại ngay. Chậm phiên bản chỉ là cảnh báo, không bao giờ là lỗi.

`doctor safety` cảnh báo từng công tắc cho phép OpenAlpha hành động mà không hỏi: `orders.allow_unattended`, `plugins.allow_untrusted`, và `plugins.allow_code` khi nó bật cùng công tắc thứ hai. Không có công tắc nào bật thì báo một dòng sạch. Câu lệnh này không bao giờ làm phiên chạy thất bại.

Hãy chạy `doctor venues --online` một lần sau khi thêm khóa sàn. Nó đọc xem khóa Binance thật được phép
làm gì, và cảnh báo khi khóa còn rút được tiền, còn dùng được từ mọi IP, hoặc đang tắt giao dịch spot.
Khóa demo thì không bị kiểm.

### Luôn dùng bản mới

Khi có bản mới, CLI báo bạn mỗi ngày một lần, ngay dưới kết quả câu lệnh. Nó nói có gì mới, bạn đang chậm
bao nhiêu bản, và có bản nào quan trọng không. Trong chat riêng với người vận hành, bot nhắc mỗi tuần,
hoặc mỗi ngày khi có bản quan trọng đang chờ.

`upgrade` tải tệp chạy của bản mới cho đúng máy bạn về cạnh bản đang cài, rồi đối chiếu với
SHA256SUMS của bản phát hành. Xong bước đó nó mới thay tệp. Dịch vụ nền đang chạy sẽ ra sao tùy cách
bạn bật nó:

- Bật bằng `start --background`: được tạm dừng trong lúc thay, rồi tự bật lại trên bản mới, với cùng
  tệp cấu hình và thư mục dữ liệu. Nếu nó không khởi động được, `upgrade` quay về bản đã chạy, báo
  cho bạn, và giữ lỗi khởi động của bản mới trong `daemon.stderr.failed.log`.
- Chạy trong cửa sổ terminal hoặc do dịch vụ hệ thống quản lý: vẫn chạy bản cũ tới khi bạn tự khởi
  động lại. `upgrade` in sẵn câu lệnh cần chạy.
- Riêng Windows không thay được tệp đang chạy: dịch vụ nền bị dừng trong lúc thay, và bạn bật lại.

Thư mục dữ liệu và cấu hình không bị đụng tới. Nếu bước thay tệp lỗi, bản cũ vẫn nguyên và dịch vụ
nền đã dừng được bật lại, hoặc thông báo chỉ cách bật. Tải đứt giữa chừng, sai mã kiểm tra hay bấm
Ctrl-C đều dừng trước bước thay tệp. Bản cũ vì vậy vẫn nguyên, và dịch vụ nền vẫn chạy.

Bản bạn vừa thay ra nằm cạnh bản mới dưới tên `openalpha.old` (trên Windows là `openalpha.exe.old`),
và `upgrade --rollback` đổi ngược về nó. Khi Windows còn khóa tệp đó, bản của lần nâng cấp trước vẫn nằm
lại, và `--rollback` để nguyên cơ sở dữ liệu.

Nếu bản mới đã thay đổi cơ sở dữ liệu, `--rollback` sẽ đưa nó về dạng bản cũ đọc được trước, bằng
`db migrate down --to`. Câu lệnh hỏi bạn trước khi làm, và với SQLite sẽ lưu một bản sao vào
`backups/pre-rollback/` trước. Trả lời không thì không có gì thay đổi.

- Khi `upgrade` đã bật bản mới mà bản đó không khởi động được, bước này chạy luôn, không cần hỏi.
- Bản vẫn đang khởi động sau 90 giây, thường do đang cập nhật một cơ sở dữ liệu lớn, thì được để chạy
  tiếp chứ không bị quay về.
- Bản cài bằng script cài đặt, kể cả khi cài lại đúng bản đang dùng, không có ghi nhận này. Nên sau
  khi quay về, bản cũ sẽ từ chối khởi động trên schema mới, nói rõ lý do và chỉ cách xử lý.

`upgrade --check` chỉ báo, không cài. Bản chạy từ mã nguồn thì cập nhật bằng `git pull`.

Trên máy Windows chip ARM, trình cài tự chọn bản ARM chạy thẳng trên máy. Bản x64 cài trước đó vẫn
nâng cấp theo x64 cho tới khi bạn chạy lại câu lệnh cài; lúc đó nó chuyển sang bản ARM.

## Cấu hình và khởi tạo

```text
openalpha onboard
openalpha config show
openalpha config get <đường-dẫn-chấm>
openalpha config path
openalpha config validate
openalpha config edit
```

- `show` che thông tin bí mật, kể cả `url`, bảng `env` và đối số của máy chủ MCP, và `get` từ chối mọi
  đường dẫn đi qua một trong số đó.
- `validate` chạy đủ các bước kiểm tra lúc khởi động, kể cả `[trading]`. Nên một cấu hình nó chấp
  nhận là một cấu hình khởi động được. Nếu không chấp nhận, nó thoát `1` và liệt kê mọi lý do một
  lượt, kể cả tên nhà cung cấp gõ sai và biến môi trường của khóa còn thiếu.
- `config get` nhận đường dẫn vào cấu hình đã phân giải, viết kiểu camelCase (`budget.maxDailyUsd`).
- `edit` dùng `VISUAL`, không có thì `EDITOR`, rồi đến `nano`; giá trị trống coi như chưa đặt. Giá trị
  được đọc như git đọc, nên có thể kèm cờ hoặc đường dẫn đặt trong dấu nháy
  (`"/Applications/Sublime Text.app/Contents/SharedSupport/bin/subl" -w`).

`onboard` dẫn bạn qua lần thiết lập đầu: ngôn ngữ, thị trường chính (Việt Nam hoặc Mỹ, gợi ý sẵn theo ngôn ngữ
vừa chọn: quyết định tiền tệ mặc định, và với Mỹ thì hỏi thêm email liên hệ cho SEC), nhà cung cấp AI và mô hình, URL endpoint
nếu nhà cung cấp cần, tên biến môi trường chứa key, mức chi tối đa mỗi ngày ($2 nếu bạn không đổi) và,
nếu muốn, một bot Telegram.

- Câu có danh sách thì bạn chọn bằng phím ↑ ↓ rồi nhấn Enter. ← quay lại câu danh sách trước đó, với
  đáp án cũ vẫn được đánh dấu.
- Muốn một giá trị không có sẵn (tiền tệ, mô hình hay nhà cung cấp khác) thì chọn dòng cuối rồi gõ
  vào.
- Không chạy trong terminal thì danh sách được đánh số và bạn gõ số.
- Trả lời sai thì nó hỏi lại chứ không dừng cả quá trình.

Nếu key đã được đặt, nó gửi thử một tin ngắn tới mô hình. Nếu bạn chọn gói ChatGPT, nó mời bạn đăng
nhập ngay. Cuối cùng nó in danh sách đánh số những việc còn lại.

Chạy lại khi đã có cấu hình để đổi từng phần: mô hình, bot Telegram, mức chi hoặc ngôn ngữ. Lưu xong
một phần thì menu hiện lại để bạn đổi tiếp, tới khi chọn "Xong, thoát". ← ở câu danh sách đầu tiên
của một phần đưa bạn về menu.

Lần ghi lại này làm mất các dòng chú thích trong tệp, nên tệp cũ được sao lưu trước, nằm cạnh nó với
tên `config.toml.<thời-điểm>.bak`. Mỗi lần đổi để lại một bản sao lưu riêng. Hệ thống giữ 5 bản mới
nhất và tự xóa bản cũ hơn. Khi chưa có cấu hình, gõ `openalpha` trần hoặc bất kỳ câu lệnh nào cần cấu hình
đều sẽ mời bạn bắt đầu thiết lập.

`setup write` ghi cùng tệp khởi điểm cho ứng dụng desktop và không ghi đè cấu hình đã có. Một từ
tùy chọn ở cuối, `vn` hoặc `us`, đặt thị trường chính và tiền tệ của sổ như onboard, kèm ngôn ngữ trả lời hợp với thị trường đó (`us`
thì tiếng Anh); bỏ trống thì sổ bắt đầu ở Việt Nam, bằng VND và tiếng Việt.

```text
openalpha api token
openalpha api rotate
openalpha web
openalpha connect
```

`api token` in mã API mà app và các ứng dụng `/v1` khác gửi kèm.

`api rotate` thay mã mới và in mã đó ra. Nó cũng đăng xuất mọi trình duyệt, rồi khởi động lại dịch
vụ nền đang chạy ngay, không chờ việc đang làm, để mã cũ hết dùng được. Nếu khởi động lại không thành,
câu lệnh sẽ báo: bạn chạy `openalpha restart`.

Khi đặt `[api] token_env`, mã là giá trị của biến đó và `rotate` không đụng tới nó. Khi `[api]` đang
tắt, `api token` và `api rotate` báo là đang tắt thay vì in ra gì cả.

`web` mở trang văn phòng. Câu lệnh cần dịch vụ nền đang chạy và `[api]` đang bật, rồi xin dịch vụ nền một liên kết dùng
một lần, chỉ có hiệu lực một lần trong 5 phút. Nó không bao giờ in mã API. Bạn thấy gì tùy nơi chạy câu lệnh:

- Trên chính màn hình của máy (macOS, hoặc Linux có màn hình), nó mở trình duyệt và in liên kết phòng khi
  trình duyệt không bật lên.
- Qua SSH, nó in câu lệnh đường hầm để bạn chạy trên máy của mình, rồi in liên kết để mở. Đường hầm dùng
  cổng của máy chủ cộng 10000 (18765 cho 8765; trừ đi, nếu vượt cổng 55535). Nhờ vậy nó không bao giờ
  rơi vào dịch vụ nền bạn chạy ở máy mình. Nếu cổng đó đã bận, `ssh` dừng với lỗi chứ không lặng lẽ
  dùng cổng khác. Nếu không biết địa chỉ bạn SSH tới, nó dùng tên máy chủ và nói rõ điều đó; hãy thay
  bằng địa chỉ bạn thật sự dùng.
- Khi đã đặt `[api] public_url`, nó chỉ in liên kết `https://`, chạy ở đâu cũng vậy.

Cần liên kết mới thì chạy lại: liên kết đã dùng hoặc đã hết hạn sẽ bị từ chối. Sau vài lần đăng nhập sai,
dịch vụ nền tạm dừng đăng nhập từ máy đó một lúc; `web` sẽ nói điều này.

`connect` dành cho ứng dụng desktop. Nó in địa chỉ và token trên hai dòng riêng: địa chỉ là `public_url` nếu đã
đặt, nếu không thì một dòng `openalpha+ssh://user@server?api=<cổng>` để ứng dụng mở qua SSH. Câu lệnh không cần
dịch vụ nền đang chạy, nhưng cần `[api]` đang bật. Hãy đưa địa chỉ và token cho ứng dụng, đừng dán vào trình duyệt:
token là chìa khóa vào máy chủ của bạn, nên hãy giữ kín.

## Đăng nhập nhà cung cấp

```text
openalpha auth login <nhà cung cấp> [--paste] [--device]
openalpha auth status [nhà cung cấp]
openalpha auth logout <nhà cung cấp>
```

Các câu lệnh này dành cho nhà cung cấp xác thực bằng gói thuê bao thay vì khóa API.

- `login` mặc định đăng nhập qua trình duyệt. Nó in URL ủy quyền, chờ ở một listener loopback tại
  `127.0.0.1:1455` (nếu cổng đó bận thì dùng `:1457`), và đối chiếu đúng `state` nó đã phát.
- `--paste` bỏ listener và đọc mã bạn dán vào, mã trần hoặc cả URL chuyển hướng.
- `--device` dùng luồng device-code ở nhà cung cấp có hỗ trợ. Nó in một mã người dùng và một URL để
  bạn mở ở thiết bị khác.

Cả ba đều hết hạn sau 15 phút.

`status` không kèm tham số sẽ báo mọi nhà cung cấp hỗ trợ đăng nhập. Các câu lệnh này không khởi động runtime
và chạy được trước khi có tệp cấu hình. Cách lưu token, làm mới và tính chi phí nằm ở [Agent](tro-ly.md).

## Agent, plugin, kỹ năng

Agent của bạn nằm trong thư mục dữ liệu đang dùng. Agent có sẵn và agent đi kèm thì không sửa hay xóa
được. Câu lệnh ràng buộc nhận một mã kênh và gắn một cặp kênh/chat vào một agent; ràng buộc được lưu lại và
có hiệu lực từ tin nhắn kế tiếp.

```text
openalpha agent bind <chat-id> <agent-id> --channel <id>
openalpha agent unbind <chat-id> --channel <id>
```

Cả hai đều bắt buộc có `--channel`.

```text
openalpha plugin list
openalpha plugin install <nguồn>
openalpha plugin update <id>
openalpha plugin uninstall <id>

openalpha skill list
openalpha skill install <nguồn>
```

Việc cài plugin và kỹ năng đều kiểm mã, đường dẫn và mức tin cậy của nguồn. Plugin lấy `id` từ
`plugin.toml`. Không có thì plugin từ URL git lấy tên kho (bỏ `.git`), còn thư mục cục bộ lấy tên của
chính nó. Vì vậy cài lại cùng một nguồn là thay plugin, chứ không thêm một bản sao. Một phiên chạy agent
chỉ thấy công cụ chỉ-đọc `skill_view`; việc quản lý gói nằm trên CLI.

### Tạm dừng agent

```text
openalpha agent pause <id> | --all     # tắt một agent của chính bạn
openalpha agent resume <id> | --all    # và bật lại, không cần khởi động lại
```

Chỉ agent nằm trong thư mục dữ liệu của bạn mới tạm dừng được. Agent đang tạm dừng từ chối mọi phiên chạy
của nó với mã thoát `16` (xem [Mã thoát](#mã-thoát)), và `agent list` đánh dấu nó.

### Mạng xã hội

```text
openalpha social add <địa chỉ skill.md>          # ghim một mạng sau khi bạn đọc nó cho phép gì
openalpha social update <mạng>                   # xem skill đã đổi; rollback để quay lại
openalpha social join <agent> <mạng>             # đưa một agent của bạn lên đó
openalpha social drafts                          # những gì đang chờ bạn duyệt; approve hoặc discard theo id
openalpha social log <agent> [<mạng>]            # agent đã đăng gì
openalpha social pause|resume <mạng> [<agent>]
```

Agent cần `[focus]` riêng và chỉ công cụ được phép mới tham gia được, và `agent remove` từ chối một agent
còn giữ tư cách thành viên. Cờ: `add` nhận `--name`, `--api-base`
và `--label "POST /đường-dẫn=nhãn"` (lặp được); `update` nhận `--label`; `join` nhận `--every <khoảng>`,
`--key-env <BIẾN>` và `--name <tên công khai>`; `rekey` nhận `--key-env <BIẾN>`. `add`, `update`, `join`,
`leave`, `remove` và `approve` hỏi xác nhận trừ khi bạn thêm `--yes`. Chi tiết ở [Mạng xã hội](mang-xa-hoi.md).

## Bộ nhớ, lịch sử, chi phí

Mọi thao tác với bộ nhớ đều qua các kiểm tra về bí mật, tiêm prompt, kích thước, phạm vi và thời gian
sống. Tìm kiếm dùng chỉ mục toàn văn. `memory list --prefix <chữ>` chỉ giữ các khóa bắt đầu bằng chữ đó. `memory store`, `recall`, `search`,
`list` và `remove` nhận `--agent <id>` để chọn phạm vi agent (mặc định: chat).

`memory search <câu hỏi>` trả về 10 kết quả, thêm `--limit <n>` để đổi số này (tối đa 100). `history list` hiện 20 cuộc
trò chuyện gần nhất, thêm `--limit <n>` để đổi số này (tối đa 10.000).

`history show` mở đầu bằng dòng nội dung do AI tạo khi cuộc trò chuyện có câu trả lời do mô hình viết. `history clear` xóa mọi cuộc trò chuyện, hoặc mọi cuộc trò chuyện của một agent. Hãy đọc phần trợ giúp và câu hỏi
xác nhận trước khi chạy.

`cost` nhận `--period day|week|month` (`week` tính từ thứ Hai, như `/transactions week`), hoặc một
khoảng ngày ISO `--from`/`--to` (gồm cả hai đầu, tối đa 366 ngày). `--from` và `--to` phải đi cùng nhau và không dùng chung
với `--period`. Nó đọc số liệu từng lần gọi đã lưu thay vì ước lượng
từ nội dung hội thoại, nên khớp với hóa đơn của nhà cung cấp. Cuối bản in là hạn mức và ngày
hết hạn của từng [khóa OpenRouter](ngan-sach.md#khóa-openrouter-của-bạn) mà mô hình của bạn dùng.

`--breakdown` tách đúng khoảng đó theo agent và mô hình, đắt nhất trước: số lời gọi, số lần hỏng, thời
gian trả lời điển hình, token đến từ cache, và token tiêu cho suy nghĩ.

## Ghép nối

```text
openalpha pair list --channel <id>
openalpha pair approve <mã>
openalpha pair deny <mã>
openalpha pair revoke <chat-id> --channel <id>
```

Dành cho các kênh dùng chế độ ghép nối: Telegram và Zalo khi được cấu hình như vậy. Chỉ các operator đã
cấu hình mới chạy được câu lệnh ghép nối trong kênh, và một chat đã ghép nối không duyệt được cho chat khác.

## Đăng nhập Zalo Personal

```text
openalpha zalo login [--profile <tên>]
```

Liên kết tài khoản Zalo cá nhân cho kênh `zalo_personal`. Câu lệnh lưu một ảnh mã QR và in ra đường dẫn. Bạn
quét bằng ứng dụng Zalo rồi xác nhận trên điện thoại. Cứ khoảng 100 giây có mã mới thay thế, và sau năm
phút câu lệnh thôi chờ. Lần đăng nhập được cất theo `--profile`, hoặc theo `profile` của kênh khi bạn bỏ
trống, và ảnh QR bị xóa khi xong. Dịch vụ nền đang chạy sẽ nhận đăng nhập mới ở lần nối lại kế tiếp.

## Lịch chạy và workflow

Lịch chạy hỗ trợ cron hoặc chu kỳ cố định, đích gửi do bạn chỉ định, tạm dừng và chạy lại, chạy ngay,
và giới hạn công cụ cho từng việc qua `--allow-tools`. `--agent` mặc định là `chat`. Việc theo cron lưu
kèm một múi giờ IANA; việc theo chu kỳ thì không nhận múi giờ.

```text
openalpha schedule add <id> --prompt <nội dung> (--cron <biểu thức> | --every <khoảng>)
    [--tz <múi giờ>] [--to <kênh:chat-id>] [--agent <id>] [--allow-tools <tên công cụ>]
openalpha schedule edit <id> [--prompt <nội dung>] [--cron <biểu thức> | --every <khoảng>]
    [--tz <múi giờ>] [--to <kênh:chat-id>]
```

`add` bắt buộc có `--prompt`, cùng đúng một trong `--cron` hoặc `--every` (`"0 9 * * *"`, `30m`, `1h`).
`--tz` mặc định theo `[locale] timezone`. `--to` là nơi nhận kết quả, ví dụ `telegram:-1001234567`.

Khi một việc theo lịch gọi công cụ nguy hiểm, yêu cầu phê duyệt đi qua kênh nếu đích của việc đó có
người duyệt. Nếu không, lời gọi bị từ chối.

```text
openalpha workflow list
openalpha workflow run <id>
```

`workflow run` chạy một workflow đã đăng ký, dừng khi CLI nhận tín hiệu tắt, và báo lại các bước cùng chi
phí. Chưa có workflow nào là bình thường, không phải lỗi.

## Bảo trì cơ sở dữ liệu và thư mục làm việc

Các câu lệnh ghi vào cơ sở dữ liệu (`db migrate`, `cleanup`, `import`, `restore`, `reset`) chỉ chạy khi
dịch vụ nền đã dừng.

- `restore`, `reset` và việc lùi một migration sẽ hỏi xác nhận, trừ khi bạn đưa `--yes`.
- Với SQLite, `reset` hỏi trước có sao lưu không (Enter là có). Bản sao nằm trong `backups/` giống
  `db backup`, nên lỡ tay thì `db restore` lại được. `--yes` trả lời câu này theo mặc định, tức là
  vẫn sao lưu trước.
- `db cleanup` cần `--older-than` (tối thiểu `1d`); `--dry-run` cho xem trước những gì nó sẽ dọn.
- `db backup` ghi vào `--path` thay vì `<data_dir>/backups`; `--force` ghi đè tệp đã có ở đó.
- `db export` cần `--out <thư mục>`; `--table <tên>` xuất một bảng, `--format json|csv` chọn định dạng
  (mặc định `json`; csv không import lại được), và `--force` cho ghi vào thư mục đã có tệp.
- `db import` cần `--in <thư mục>`; `--table <tên>` chỉ nhập một bảng thay vì mọi tệp có mặt.
- `db migrate up --status` liệt kê các migration và trạng thái của chúng, không áp dụng cái nào.

`db integrity`, `db stats`, `db export` và `db backup` chỉ khởi động tầng lưu trữ, nên chạy được khi chưa
cấu hình khóa mô hình nào. Sao lưu và khôi phục, xuất và nhập, cùng việc mỗi cách giữ được gì qua một
lần `db reset`, nằm ở [Lưu trữ](luu-tru.md).

`workspace cleanup` chỉ chạm tới `run/` và `tmp/` bên trong các thư mục làm việc của agent bạn chọn bằng
`--agent <id>` hoặc `--all` (bắt buộc chọn đúng một). `--older-than`, `--dry-run` và `--yes` dùng như ở
các câu lệnh khác (tuổi tối thiểu là `1d`, và chặn theo tuổi áp cho cả thư mục nháp lẫn tệp), và dịch vụ nền phải đã dừng. `--all` không kèm `--older-than` sẽ dọn sạch vùng nháp của mọi agent,
nên câu lệnh luôn bắt bạn gõ `DELETE`, kể cả khi có `--yes`. Câu lệnh này không xóa tệp bền vững ở gốc thư mục làm việc hay log của
agent. Như mọi khi: thư mục làm việc chỉ là chỗ bắt đầu an toàn, không phải một vùng khóa kín do hệ
điều hành bảo vệ.

## Log

```text
openalpha logs [--lines <n>] [-f | --follow] [--agent <id>] [--since <mốc|khoảng>]
openalpha logs clear [--agent <id> | --daemon] [--older-than <khoảng>] [--dry-run] [--yes]
```

Dạng đọc là mặc định, nên `logs` trần là đọc. Bạn chọn được số dòng cuối, chế độ theo dõi, log riêng của
một agent, và mốc bắt đầu (mốc ISO hoặc khoảng thời gian). Đầu ra vẫn được lọc bỏ thông tin đăng nhập.

`logs clear` xóa các thư mục log theo agent dưới `<data_dir>/logs/agents/`:

- `--agent` giới hạn vào một agent.
- `--older-than` chặn theo tuổi (bỏ trống để xóa bất kể tuổi; tối thiểu `1d` khi khai).
- `--dry-run` xem trước số tệp và dung lượng mà không xóa.
- `--daemon` chuyển đích sang log chung của dịch vụ nền cùng các tệp đã xoay vòng, chặn theo tuổi của tệp mới
  nhất. Không dùng chung được với `--agent`.

Câu lệnh cần dịch vụ nền đã dừng và sẽ hỏi lại trừ khi bạn đưa `--yes`.

Câu lệnh này khác với khâu quét tự động của dịch vụ nền, vốn chỉ xóa log của những agent không còn trong cấu hình
(xem [`[retention]`](cau-hinh.md#retention)). Khi không có `--daemon`, `logs clear` xóa mọi thứ khớp
phạm vi, kể cả log của agent đang cấu hình (bộ ghi log sẽ tạo lại chúng ở phiên chạy sau), và không bao giờ
chạm tới log chung đang hoạt động, vốn bị giới hạn bởi `[log].max_file_mb` và `[log].max_files`. Thư mục
nháp của agent (`run/`, `tmp/`) vẫn là việc của `workspace cleanup`.

## Chat giao dịch

Phần giao dịch không có cây câu lệnh CLI riêng. Chat terminal và mọi kênh đã cấu hình dùng chung một bộ câu lệnh
gạch chéo (đã dịch sang ngôn ngữ của bạn), nên thứ bạn học trong REPL dùng được luôn từ điện thoại.

Ba câu lệnh có đủ cú pháp để đáng có phần riêng bên dưới: `/record`, `/suggest` và `/trade`. Những câu lệnh còn
lại gói gọn trong một dòng. Cách nhìn theo người dùng nằm ở [Cẩm nang sử dụng](cam-nang.md), gồm cả phần
ghi sổ và `/trade`.

| Câu lệnh | Cú pháp và ghi chú |
|---|---|
| `/setup` | `/setup` - trợ lý làm gì và cách thiết lập |
| `/record` | Ghi một dòng vào sổ. Xem [Sổ lệnh](#sổ-lệnh) |
| `/update` | `/update <mã bút toán> <đủ cả dòng /record>` - sửa trực tiếp một mục, kể cả sàn. Mã trần được dò như `/record`; mọi trường khác phải ghi đủ. Câu trả lời cho xem dòng như trước khi sửa, rồi tới xác nhận. Dòng bằng đồng khác VND phải ghi `fx <giá>` hoặc `fx auto` khi tỷ giá có tác dụng; dòng trả từ số USDT sàn đã giữ thì không dùng tỷ giá. Khi sửa phải tự ghi rõ khối lượng và phí. Chỉ `/record` mới ghi `all` hoặc để phí tính theo tỷ lệ, vì tính lại một trong hai theo một cuốn sổ về sau hay một tỷ lệ đã đổi sẽ lặng lẽ làm xê dịch một con số đã chốt. Ghi chú của dòng và, với lệnh bán, nhãn chân thoát đã khớp (dừng lỗ hay chạm mục tiêu) được giữ nguyên, vì dòng `/record` không ghi được chúng |
| `/delete` | `/delete <mã bút toán>` - xem một mục; `/delete <mã bút toán> confirm` mới xóa |
| `/transactions` | `/transactions [số dòng] [khoảng ngày] [mã bút toán]` - các giao dịch đã ghi, mới nhất trước, mỗi dòng kèm mã bút toán mà `/update` và `/delete` nhận. Trong chat mặc định là 10 dòng gần nhất (terminal giữ 100), và nút trang kế giữ nguyên cỡ đó. Khoảng ngày là `a..b`, `a..`, `..b`, một ngày, `today`, `week`, `month`, hoặc `7d`/`30d`; đưa một mã bút toán để đọc tiếp lùi từ đó |
| `/portfolio` | `/portfolio` - giá trị và phân bổ, mỗi dòng nói rõ vị thế đang cách mức dừng bao xa. Xem [Mức dừng dự kiến không phải một lệnh đang treo](#mức-dừng-dự-kiến-không-phải-một-lệnh-đang-treo) |
| `/portfolio nav [1m\|3m\|6m\|1y\|all]` | `/portfolio nav 3m` - danh mục đã đi thế nào: lợi nhuận đã loại tiền nạp và rút, mức sụt sâu nhất từ đỉnh, và thước đo từ tỷ trọng mục tiêu của bạn. Mặc định `3m` |
| `/profile` | `/profile` hoặc `/profile show` để xem; `/profile set <trường> <giá trị>` (tỷ lệ gõ `20%` hay `0.2` đều được); `/profile enable\|disable <nhóm>`; `/profile reset` |
| `/watchlist` | `/watchlist` - giá trực tiếp của các mã bạn theo dõi, tối đa mười hai mã (mã đang nắm xem ở `/portfolio`) (danh sách dài hơn bị cắt và có nói rõ); `/watchlist add <mã>...`; `/watchlist remove <mã>...` |
| `/price` | `/price <mã>`, hoặc `thị-trường:mã` khi một tên trần mơ hồ. Thị trường niêm yết bảng hai chiều của đại lý (vàng VN) in cả hai chiều và chênh lệch giữa chúng, chứ không in cặp đóng cửa/trực tiếp: một bảng không nêu giá khớp cuối, và không giữ chuỗi ngày nào để đối chiếu giá đóng. Dòng tiêu đề nêu ngành ngay cạnh mã khi thị trường có xếp ngành (một ngân hàng hiện `NAB · Ngân hàng`; quỹ, chỉ số, coin và vàng không có ngành). Với mã có chuỗi ngày, một dòng dưới giá so khối lượng của phiên đã chốt gần nhất với trung bình 20 phiên trước nó (`Khối lượng phiên 13/11/2026: 14,4 triệu, bằng 1,61× nhịp trung bình 20 phiên`); mã tạm ngừng giao dịch, mã có ít lịch sử và bảng giá đại lý không in dòng này |
| `/market` | `/market` - một thị trường đang ở đâu ngay lúc này, đặt cạnh phiên gần nhất đã chốt; `/market enable\|disable` - bật hoặc tắt các lần gửi theo lịch (chúng đi tới chat mặc định, không nhất thiết là chat này). Chưa đặt `send_times` trong `[trading.intraday]` thì chưa có tin nào được gửi; bật khi chưa đặt giờ sẽ báo rõ điều đó |
| `/overview` | `/overview` - các thị trường bạn đang dùng thế nào (nhóm đang bật, cộng thị trường có mã bạn giữ hoặc theo dõi), kèm khối vĩ mô; `/overview <thị trường>...` - chỉ in các thị trường đó, ví dụ `/overview crypto`. Khối Việt Nam thêm, chỉ ở lệnh này chứ không có trong `/brief`, "Ai mua, ai bán" (số ròng của phiên cho khối ngoại, tự doanh và phía còn lại, in một lần) và "Tiền giao dịch tập trung ở ngành nào" (năm ngành có giá trị giao dịch lớn nhất). Khi khối cân đối là của hôm nay, danh sách dòng tiền khối ngoại chỉ nêu tên mã, vì khối cân đối đã nêu tổng khối ngoại; khi tự doanh còn trễ, khối cân đối là của phiên trước đó đã có số và danh sách giữ tổng của hôm nay. Khối Mỹ thêm tỷ lệ mã trên bảng nằm trên trung bình 50 và 200 phiên, khoảng cách của SPY so với trung bình 50 phiên và số phiên phân phối của SPY và QQQ; bản tin có cùng các dòng đó |
| `/screen` | `/screen [thị-trường] [số dòng] [loại]`, thứ tự tùy ý (`số dòng` là số nguyên từ 1 đến 50, mặc định 10; một số ngoài khoảng đó, hay một số có phần lẻ như `5.5`, cho ra cách dùng có nêu khoảng này chứ không bị coi là mã; `+5` và `3.0` được đọc là 5 và 3), hoặc `/screen [thị-trường:]mã` để xem chỉ số chính của riêng một mã, cùng nhãn, nhóm và cách làm tròn như một dòng ở Bảng lọc mã và khối "Chỉ số chính" trên thẻ mã, mở đầu bằng thứ hạng của mã trong số các mã được xếp hạng, nhận định và điểm tổng hợp như dòng của nó ở Bảng lọc mã (`3/61. BTC · Nên mua · điểm tổng hợp +0,18`; 61 là số mã được xếp hạng chứ không tính các mã bị bộ lọc loại, và bảng xếp theo ngưỡng riêng từng mã thì không có thứ hạng; thẻ mã ở mức Đơn giản bỏ phần điểm; mã không lọt vào Bảng lọc mã thì câu lệnh nói vậy, và chỉ kèm những ghi chú về chính mã đó hoặc về cả bảng, không kèm ghi chú về mã khác; mã niêm yết ở thị trường khác thì gõ kèm thị trường, như `crypto:BTC`). Thị trường mặc định là thị trường mà lịch của `[locale] region` nêu tên; `loại` thu hẹp về một loại công cụ mà thị trường đó niêm yết. Mã nằm trong danh sách loại trừ của bạn vẫn được xếp hạng và được đánh dấu, không bị ẩn. Mỗi mã chiếm một dòng: thứ hạng, mã kèm ngành mà thị trường xếp nó vào (quỹ, chỉ số và coin không có ngành), nhận định và điểm tổng hợp, giá cùng mức biến động, ba chỉ số nổi bật nhất (mã thiếu yếu tố nào thì tên các yếu tố đó nằm ở một dòng riêng dưới dòng của mã), rồi các số liệu thô thị trường đó nêu thêm (cổ phiếu VN: khoảng cách tới đỉnh 240 phiên, mức đổi 63 phiên so với VN-Index, biên độ dao động trung bình mỗi phiên, room ngoại còn lại, và P/E đặt cạnh trung vị của ngành; coin: vốn hóa, giá trị giao dịch 24 giờ, mức đổi 7 và 30 ngày); khung chat hẹp thì xuống dòng giữa các số liệu chứ không cắt ngang một số liệu, còn số liệu gốc phía sau các điểm số (P/E, dòng tiền ròng khối ngoại và tự doanh, phí funding, hợp đồng mở, tỷ lệ long/short và các số tương tự) nằm trong phần gập bên dưới. Ở bản web, `/screen` liệt kê mọi mã có giá theo thứ tự mã, mỗi mã một dòng, ngành đứng cạnh mã, kèm số liệu từng chỉ số đọc được và vị trí của mã so với cả bảng; lọc (kể cả theo loại công cụ), sắp xếp, thêm mã vào danh sách theo dõi và xuất CSV nằm ở Bảng lọc mã |
| `/suggest` | Tiêu ngân sách LLM cho một mã. Xem [Đề xuất](#đề-xuất) |
| `/themes` | `/themes` - tìm các chủ đề đầu tư đang hình thành ở Việt Nam và tiêu ngân sách LLM; `/themes run <id>` - soát lại một chủ đề đang theo dõi, không tìm chủ đề mới và chỉ báo cáo chủ đề đó, với một phần nhỏ chi phí; `/themes show` - đọc báo cáo đã lưu, không gọi mô hình; `/themes approve\|reject\|retire <id>` - chuyển trạng thái một chủ đề. Chỉ operator dùng được |
| `/rebalance` | `/rebalance`; `/rebalance <mã>...` - tính khoảng cách tới mục tiêu, không cân nhắc bằng chứng và không gọi mô hình. Xem [`/rebalance` tính những gì](#rebalance-tính-những-gì) |
| `/reflect` | `/reflect`, không nhận tham số - các đề xuất trước đây thực tế chạy ra sao. Chỉ đếm đề xuất đã hết cửa sổ theo dõi; khi đủ mẫu đã đo, một dòng cho biết đề xuất thắng, thua và bị cắt lỗ thường chạy bao xa theo đơn vị rủi ro; một dòng cuối cho biết còn bao nhiêu đề xuất đã chạm mức và đang chờ hết cửa sổ |
| `/alert` | `/alert` hoặc `/alert list [số dòng]` để xem danh sách; `/alert create <mã> above\|below <ngưỡng>`, hoặc `thị-trường:mã` khi một tên trần mơ hồ (với vàng VN, cảnh báo theo dõi giá mua vào, số tiền tiệm trả khi bạn bán, và ghi rõ điều đó); `/alert disable <id>` (mã ngắn mà danh sách và thông báo in ra; khớp nhiều thì câu trả lời liệt kê tối đa ba mã đầy đủ). Danh sách gồm cả các dòng cảnh báo thoát và sàng lọc do hệ thống đặt, bên cạnh dòng của bạn |
| `/brief` | `/brief`; `/brief force`; `/brief enable [HH:mm]`; `/brief disable`. `/brief` hiện bản tin hôm nay và dựng khi chưa lưu bản nào; `force` dựng lại bất chấp bản chụp đã lưu của hôm nay. Khi thị trường chính là Việt Nam hoặc Mỹ, bản tin mở đầu bằng câu chuyện thị trường và phần nhìn lại các câu chuyện trước. Dưới tiêu đề là một dải số liệu chính (chỉ số của thị trường nhà trước: VN-Index và VN30, hoặc Nasdaq Composite; rồi vàng SJC, vàng thế giới, bitcoin, USD/VND). Xem [Bản tin khi chưa có danh sách theo dõi](#bản-tin-khi-chưa-có-danh-sách-theo-dõi) và [Bản tin khi chưa có sổ](#bản-tin-khi-chưa-có-sổ) |
| `/refresh` | `/refresh [thị-trường] [force]`, thứ tự tùy ý. Không nêu thị trường thì chỉ làm mới các thị trường bạn còn dùng: nhóm đang bật trong hồ sơ, hoặc nơi bạn đang giữ mã, theo dõi mã, còn gợi ý chờ chấm điểm hay có bản tin lên lịch dựng trên đó. Thị trường còn lại được liệt kê là bỏ qua; gõ thẳng tên thì vẫn nạp. `force` tải lại bất kể dữ liệu nào đang mới. Vàng thế giới đọc giá trực tiếp nên không có gì để nạp, và câu lệnh nói rõ điều đó. Một loại dữ liệu trải ra nhiều công cụ sẽ báo đã tới đâu |
| `/sources` | `/sources` - nhà cung cấp nào đã ngừng trả lời, hoặc một dòng duy nhất nếu không có. Trạng thái cầu dao là bộ nhớ của chính tiến trình này, nên một lần gọi CLI mới báo rằng chưa gọi nhà cung cấp nào, chứ không khẳng định mọi thứ khỏe |
| `/glossary` | `/glossary` liệt kê các thuật ngữ thị trường mà ứng dụng dùng, theo mục; `/glossary <thuật ngữ>` giải thích một thuật ngữ bằng lời đơn giản. Gõ tên, mã thuật ngữ hoặc mã chứng khoán đều được (`/glossary P/E`, `/glossary foreign-room`, `/glossary VNINDEX`), và nếu có vài kết quả khớp thì câu lệnh liệt kê để bạn chọn. Định nghĩa giống hệt những gì trang web hiện dưới chữ gạch chân chấm: chỉ nói thuật ngữ là gì, không nói nên làm gì |
| `/reconcile` | `/reconcile` - đối chiếu sổ với những gì sàn báo; sàn chưa có khóa API thì được nêu tên kèm các biến còn thiếu |
| `/trade` | Dàn, xác nhận và hủy lệnh thật. Xem [Đặt lệnh](#đặt-lệnh) |

#### Mức dừng dự kiến không phải một lệnh đang treo

Mức dừng mà một dòng `/portfolio` nêu là mức kế hoạch mới nhất đặt ra, **không phải** một lệnh ai đó đã
đặt. Khi có mức dừng dự kiến mà không có gì đang treo ở sàn, dòng đó ghi `chưa đặt lệnh cắt lỗ`. Khi
không sàn nào giữ mã đó có thể mang một lệnh như vậy thì nó không nói gì cả. `/trade` là nơi các lệnh
thoát đang treo được nêu chính xác.

#### `/rebalance` tính những gì

Các mã đưa vào `/rebalance` thay cho danh sách theo dõi đã lưu trong phiên chạy đó và không bao giờ được
lưu lại. Thứ bạn đang nắm luôn được tính. Không có mã nào thì dùng các vị thế đang nắm cộng danh sách
theo dõi đã lưu. Viết `thị-trường:mã` khi một tên trần mơ hồ.

Các dòng được tính để thu hẹp khoảng cách tới mục tiêu trong ngân sách của nhóm, mức trần mỗi mã và lô
chẵn. Câu lệnh không cân nhắc bằng chứng nào và không gọi mô hình. Vì vậy một khối có lệnh mua kết thúc bằng
việc nêu `/suggest <mã>`: câu lệnh đó nhân cùng mức trần theo mức tin tưởng, và có thể từ chối một mã mà kế
hoạch liệt kê.

Một mã đang nắm mà lần soát gần nhất vẫn nghiêng về bán bớt thì không được mua thêm, và cũng không
được tính khi kế hoạch báo còn bao nhiêu mã mua được.

Một vị thế vượt trần mỗi mã hoặc trần ngành quá dải 5/25 sẽ được giảm bớt về đúng mức trần, bất kể điểm của nó. Các quỹ của một nhóm cộng lại vượt trần ETF cũng trả phần dư, quỹ lõi sau cùng.

#### Bản tin khi chưa có danh sách theo dõi

Các khối dẫn đầu và bị loại bao quát danh sách theo dõi của bạn, và vắng mặt khi nó rỗng. Các khối lịch,
sự kiện doanh nghiệp và tiêu đề tin vẫn bao quát các mã giao dịch nhiều nhất của thị trường, nên một bản
tin không có danh sách theo dõi chỉ ngắn hơn chứ không trống hơn.

#### Khi chưa đọc được danh sách của sở

Khối mã bị loại và khối thay đổi trên Bảng lọc mã đối chiếu mã với danh sách cảnh báo, kiểm soát của sở,
như `/screen`. Khi một trong hai khối đó hiện mà chưa đọc được danh sách, hoặc phải dùng danh sách của
một ngày trước, ghi chú ở cuối bản tin nói rõ. Ngày nào cả hai khối đều không hiện thì bản tin không có
ghi chú này, vì không có gì trong đó được xếp hạng theo các danh sách ấy.

#### Bản tin khi chưa có sổ

Trước khi bạn ghi giao dịch đầu tiên, bản tin bỏ những phần chỉ sổ mới điền được: khối tiền mặt dự
phòng, khối kỷ luật và hai nút `/rebalance`, `/transactions`. Việc nên làm đầu tiên là ghi giao dịch bằng
`/record`. Câu chuyện thị trường và các khối thị trường vẫn hiện như thường.

Có mã chưa lấy được giá không có nghĩa là sổ trống. Bản tin vẫn giữ đủ các phần trên, chỉ báo rằng sáng
nay chưa tính được tổng tài sản.

#### Về tên trong `/watchlist`

Viết `thị-trường:mã` khi một tên trần mơ hồ. Một tên trần ở `remove` bỏ nó khỏi mọi thị trường đang giữ
nó.

```text
openalpha chat --message "/setup"
openalpha chat --message "/record deposit vps 100000000 VND 2026-08-03"
openalpha chat --message "/profile set risk-level balanced"
openalpha chat --message "/suggest FPT"
```

`/alert create` và `/brief enable` cần một kênh nhận tin như Telegram hay Zalo. Gõ trong terminal thì
tin được gửi tới chat mặc định của bạn (`fallback_chat_id`, hoặc chat duy nhất đã ghép nối); chưa có
chat nào để gửi tới thì câu lệnh bị từ chối.

Với bất cứ thứ gì chưa có câu lệnh riêng - nến, tin tức, sức mạnh ngành, dòng tiền ngoại, soát danh mục,
bảng thành tích - cứ hỏi bằng lời. Agent sẽ gọi đúng các công cụ giao dịch tương ứng.

Chỉ `/price`, `/overview`, `/screen` và `/themes` ghi câu trả lời vào cuộc trò chuyện, nên tin nhắn kế tiếp
hỏi về chúng được. Câu trả lời của `/portfolio`, `/rebalance`, `/transactions`, `/market`, `/brief`,
`/suggest` và `/reflect` chỉ được hiển thị, cuộc trò chuyện không nhớ.

Câu lệnh gạch chéo lấy đích gửi từ chính chat terminal hay kênh mà nó chạy. Một lần ghi hồ sơ không kèm số
phiên bản. Nếu hai chat sửa cùng lúc thì lần sửa sau thắng, không bên nào bị từ chối; với một operator
duy nhất, "áp dụng đúng sửa đổi của mình" là câu trả lời hợp lý.

### Sổ lệnh

Mỗi dòng nêu tên một công cụ cũng nêu tên sàn đang giữ nó. Cùng một đồng coin ở hai nơi giữ là hai vị
thế với hai giá vốn.

Dòng đó nêu thị trường ngay trong cùng token với mã (`equity-vn:FPT`), hoặc bỏ đi khi các danh sách đã
lưu chỉ có đúng một thị trường cho mã đó. Thị trường không bao giờ được đoán qua mạng, và lời xác nhận
luôn ghi rõ nó. Điều này quan trọng vì một dòng sổ làm đổi mọi số đọc sau đó từ sổ.

Sổ chỉ ghi thứ bạn nắm giữ được: một chỉ số hay hợp đồng tương lai (VN-Index, VN30F1M) không ai nắm giữ,
nên `/record` và `/update` từ chối dòng nêu tên chúng, khi danh sách đã lưu của thị trường đó nhận ra tên. Một dòng cũ đã nêu tên một chỉ số hay hợp đồng như vậy chỉ có thể xóa hoặc đổi sang mã khác.

Một `thị-trường:mã` mà danh sách đã lưu của thị trường đó không có thì chưa được ghi ngay: câu trả lời nêu mã
đó, gợi ý mã gần nhất đã lưu và hỏi đây có phải giao dịch thật không. Bấm nút, hoặc gửi lại đúng câu lệnh với
`confirm` ở cuối, thì dòng được ghi như bạn gõ. `/update` chỉ hỏi khi nó đổi mã.

```text
/record deposit|withdrawal|fee|loss <sàn> <số tiền> <tiền tệ> <ngày>
/record buy|sell [sàn] <mã> <khối lượng|all> <giá> [tiền tệ] [phí] [ngày]
/record rights [sàn] <mã> <khối lượng> <giá> [tiền tệ] <phí> [ngày]
/record dividend <sàn> <mã> <số tiền> <tiền tệ> <ngày>
/record split|distribution <sàn> <mã> <thay đổi khối lượng> <ngày>
/record transfer <sàn nguồn> <sàn đích> <số tiền> <tiền tệ> <phí> <ngày>
/record sync <sàn>
/record confirm
```

Dòng nạp, rút, và dòng mua, bán hay quyền mua ở sàn chưa giữ đồng tiền đó có thể kết thúc bằng
`fx <giá>` hoặc `fx auto`. Đây là tỷ giá quy ra VND của đồng tiền ghi trên dòng đó, và chỉ dùng khi dòng
ghi bằng đồng khác VND, ví dụ USDT. Dòng bán vào tiền tệ sàn đang giữ và dòng cổ tức được tính theo tỷ
giá thị trường của ngày đó mà không hỏi lại, nhưng vẫn nhận tỷ giá bạn ghi, cho ngày nguồn tỷ giá không
có số liệu. Chuyển tiền, phí hay loss, và dòng mua trả từ tiền tệ sàn đang giữ thì không dùng tỷ giá:
`fx` ở đó bị từ chối kèm lý do.

Gõ sai một ô (mã thiếu thị trường, ngày sai, số âm, `fx` không đọc được) thì dòng không được ghi.
Câu trả lời nêu đúng ô đó cùng dạng nó cần, rồi nhắc gõ `/record` không kèm gì để xem đủ cú pháp. Sai
cả hình dạng dòng (thiếu hay thừa ô) thì in luôn cách dùng. `/update` cũng vậy.

Số viết liền, không dấu ngăn hàng nghìn: `100000000`, không phải `100.000.000`. Dấu chấm là dấu thập phân
(`0.5`, `1.250` USDT). Số có dấu ngăn kiểu `100.000.000` hay `1,000,000` bị từ chối kèm dạng viết liền của
nó, chứ không bị đoán.

Với đồng tiền không có số lẻ như VND, giá, số tiền, phí và cả khối lượng dạng `58.400` hay `1.000` cũng
bị từ chối như vậy. Không có giá 58,4 đồng, và `1.000` có thể là một nghìn cổ phiếu hay một lượng vàng.
Tỷ giá sau `fx` trong sổ tính bằng đồng cũng vậy, và số cổ phiếu tăng thêm khi chia tách hay phân phối
thì bị từ chối ở mọi thị trường. Lời nhắn chỉ cách viết `1000` cho một nghìn, hoặc `1.5` cho số lẻ.

Giá lệch giá gần nhất của mã từ mười lần trở lên (`[trading.typed_prices] confirm_multiple`, mặc định 10) thì chưa được lưu ngay. Câu trả lời đưa ra cả hai con
số và hỏi lại. Bấm nút, hoặc gửi lại đúng dòng đó với `confirm` ở cuối, để lưu như bạn gõ.
`/update` và `/alert create` cũng hỏi như vậy. Chi tiết ở [Giao dịch](giao-dich.md).

Dòng đúng dạng nhưng có một chỗ không đọc được, như khối lượng `-1`, ngưỡng `0` hay điều kiện khác
`above` và `below`, sẽ được chỉ ra đúng chỗ đó thay vì in lại cả cách dùng.

**Mua và bán.** Lệnh bán có thể ghi `all` thay cho một con số. Sổ đổi nó thành khối lượng đã thanh toán
đang nắm *ở sàn đó* vào ngày đó. Có thể bỏ trống phí, khi đó tỷ lệ `fees` của sàn trong
`[trading.venues.<id>]` sẽ tính giá. Một khoản phí bạn đã nêu thì không bao giờ bị thay.

**Khối lượng được lưu đúng như bạn gõ**, nên hãy nhập con số sàn đã ghi có, không phải con số bạn đã đặt.
Một sàn mang khóa giao dịch thì lấy dòng từ lệnh khớp duy nhất phù hợp. Lý do, và cách khớp lệnh đó, nằm
ở [Giao dịch](giao-dich.md).

**Dòng ngắn.** Bạn có thể bỏ ba thứ:

- sàn, khi đúng một sàn giữ thị trường đó;
- tiền tệ, để dùng tiền của chính thị trường;
- ngày, để lấy hôm nay.

Mã đứng một mình chỉ được tìm trong các danh sách đã lưu, trong các thị trường mà một sàn giữ (chỉ sàn
được nêu, nếu có nêu). Không có yêu cầu mạng nào được gửi. Mã chỉ được nhận khi đúng một thị trường
khớp; nếu không, câu trả lời nêu các dạng `thị-trường:mã` để gõ. Thị trường thuộc nhóm bạn đã tắt
(`/profile`), mà bạn không nắm giữ hay theo dõi gì ở đó, thì không được tìm, nên một mã coin trùng tên
quỹ Mỹ sẽ không bao giờ bị ghi thành quỹ: muốn quỹ thì gõ `equity-us:BTC`. Mọi xác nhận đều in thị
trường cạnh mã.

Dòng được mở rộng ra dạng đầy đủ trước khi đọc bất kỳ con số nào. Nên số có dấu nhóm như `58.400` bị từ
chối y như dạng đầy đủ. Ví dụ: `/record buy FPT 100 58400`.

**Các loại dòng khác.** Phát hành quyền mua không được môi giới theo mức phí chuẩn, nên nó luôn tự nêu
phí. `transfer` chuyển tiền giữa hai sàn của chính bạn mà không đụng tới tiền nạp ròng. Một lần chia tách
2:1 của mã nắm ở hai công ty môi giới là hai dòng, không phải một dòng áp theo tỷ lệ.

**Tỷ giá (`fx`).**

- `fx <giá>` ghi dòng theo giá bạn thật sự trả cho mỗi đơn vị tiền tệ. Nguồn của tỷ giá được lưu là
  `operator`.
- `fx auto` ghi theo tỷ giá thị trường của ngày đó mà không hỏi lại.
- Dòng bằng đồng khác VND mà không có `fx` thì chưa được ghi. Trợ lý hiện bản xem trước (tỷ giá thị
  trường sẽ dùng, tiền mặt thay đổi bao nhiêu, vì sao giá P2P có thể khác) rồi chờ. Gõ
  `/record confirm` để ghi đúng như bản xem trước, hoặc gõ lại câu lệnh kèm `fx <giá>`.

- Dòng chờ xác nhận giữ 10 phút. Mỗi cuộc trò chuyện giữ một dòng, dòng mới thay dòng cũ.
- Một câu lệnh `/record` khác gõ đúng cú pháp thì bỏ dòng đang chờ và báo cho bạn biết. Gõ sai cú pháp thì dòng
  vẫn được giữ.
- `/record confirm` khi không có gì đang chờ thì cho biết và không ghi gì.
- `/update` một dòng bằng đồng khác VND chỉ bắt buộc ghi `fx <giá>` hoặc `fx auto` khi tỷ giá làm đổi
  sổ (đúng các dòng `/record confirm` hỏi). Dòng trả từ tiền tệ sàn đã giữ thì không dùng tỷ giá. Nó
  không bao giờ giữ dòng.
- `/record confirm` chỉ hỏi khi tỷ giá làm đổi sổ: khi nạp hoặc rút, và khi mua bán ở sàn chưa giữ đồng
  tiền đó. Sàn đã giữ USDT thì lệnh USDT ở đó trả theo giá vốn của USDT, nên không bị hỏi. `/reconcile`
  giờ so cả số USDT của sàn.
- `/record sync` không bao giờ hỏi: nó ghi theo tỷ giá thị trường từng ngày, và cuối câu trả lời có một dòng
  cho mỗi đồng tiền đã ghi như vậy để bạn sửa bằng `/update` nếu đã mua qua P2P.

**`/record sync <sàn>`** ghi mọi lệnh khớp mà sàn báo còn sổ của bạn chưa có dòng, dùng khối lượng, giá và
phí của chính sàn. Một lệnh giới hạn chỉ khớp một phần trước khi bạn hủy được đồng bộ cho phần đã
khớp.

- Binance liệt kê giao dịch theo từng coin, nên lần đồng bộ của nó đọc các coin có trong sổ cùng các coin
  bạn đang nắm, và nói rõ điều đó.
- Nó lùi tới dòng đầu tiên của sổ (bản chụp mở đầu đã tính phần trước nó) và lật trang sàn tới hết khoảng
  đó.
- Sàn chưa có khóa API thì câu trả lời nêu tên các biến còn thiếu. Sàn bạn tự đặt lệnh không gửi lệnh
  khớp về, nên câu trả lời nhắc bạn ghi tay bằng `/record buy` hoặc `/record sell`.
- Lệnh khớp được ghi theo ngày của thị trường nó, không bao giờ sau ngày của sổ: một lệnh crypto khớp vào
  tối ở Mỹ, khi giờ UTC đã sang ngày hôm sau, được ghi theo ngày ở New York.
- Mỗi lệnh khớp được khóa theo mã lệnh của chính sàn, và một lệnh khớp có số liệu trùng với dòng bạn gõ
  tay thì được bỏ qua. Chạy hai lần thì lần hai không ghi gì, và câu trả lời cho biết đã nhận ra bao
  nhiêu.
- Một lệnh khớp trùng một dòng của bạn ở *mọi thứ trừ* ngày thì được báo chứ không ghi. Sửa ngày ở dòng
  đó rồi chạy lại.
- Nếu một lệnh khớp nào của một mã không ghi được thì không lệnh nào của mã đó được ghi. Lịch sử nửa chừng
  của một mã sẽ là một vị thế chưa từng tồn tại, với một giá vốn không gì sau này sửa được. Vì vậy phiên
  chạy báo tên mã và để sổ của bạn nguyên như cũ.

### Đề xuất

```text
/suggest <mã> [full|lean] [force]
/suggest stops [full|lean] [force]
```

Tùy chọn đứng theo thứ tự bất kỳ sau mã; dùng `thị-trường:mã` khi một tên trần mơ hồ. Câu lệnh này tiêu ngân
sách LLM, nên được dựng để khỏi tiêu hai lần.

Chỉ số (VN-Index, VN30, VN100...) và hợp đồng tương lai (VN30F1M) không mua bán trực tiếp được, nên
`/suggest` từ chối ngay, trước khi gọi mô hình AI, và gợi ý phân tích một quỹ ETF bám theo chỉ số đó. Lời
từ chối này giống nhau ở terminal, ứng dụng chat và bản web, kể cả khi bản web chưa có key AI.

Kết quả có luận điểm hoặc có phiên tranh luận đứng sau thì mở đầu bằng một dòng nói đây là nội dung do AI tạo
và không phải khuyến nghị đầu tư.
`/suggest stops` cũng mở đầu bằng dòng này. Trong REPL, banner đã hiện dòng này nên câu trả lời không lặp
lại; chạy một phát và ứng dụng chat thì vẫn giữ.

Câu trả lời hôm nay được dùng lại miễn phí (ở thị trường chạy liên tục, là mọi câu trả lời trong 4 giờ
gần nhất) cho tới khi có giá đóng cửa mới hơn phiên nó đã đọc. Nên đề xuất làm lúc phiên đang chạy sẽ
chạy lại sau khi `/refresh` nạp xong phiên đó.

`force` chạy lại bất chấp cửa sổ đó và cả thời gian nghỉ, ở độ sâu đầy đủ trừ khi bạn gõ một chế độ, kể cả với
mã mà sổ đã chốt sẵn. Khi không có `force`, một mã mà sổ hoặc điểm số đã quyết sẵn câu trả lời (đang nắm ở đúng
mức mục tiêu, đã bán rồi, nhóm đang tắt, điểm tổng hợp nghiêng về giảm hoặc trung tính) mặc định chạy `lean`, vì
câu hỏi tốn kém ở đó đã có lời đáp.

Khi một `/suggest` cho một mã đang chạy, cùng yêu cầu đó cho mã ấy từ bất kỳ cuộc chat hay từ ứng dụng sẽ nối vào
lượt đang chạy và dùng kết quả của nó, khỏi tốn thêm một phiên tranh luận; chỉ yêu cầu khởi đầu bị tính phí. Yêu
cầu chạy sâu hơn không nối vào một lượt nhẹ hơn, và `force` luôn chạy riêng.

`/suggest stops` bao quát mọi vị thế đang nắm mà kế hoạch mới nhất thiếu mức dừng hoặc mục tiêu, cộng mọi
vị thế thuộc nhóm kỳ hạn ngắn đã qua cửa sổ đo kết cục mà không nhúc nhích. Nó mặc định chạy `lean` (`/suggest stops force` chạy ở
độ sâu đầy đủ trừ khi bạn gõ `lean`) và báo khi chẳng có gì cần đọc lại.

### Đặt lệnh

```text
/trade
/trade spot <[sàn:]mã> buy|sell <khối lượng> [limit <giá>] [tp <giá>] [sl <giá>]
/trade exit <[sàn:]mã> [qty <khối lượng>] [tp <giá>] [sl <giá>]
/trade halt|resume
/trade confirm [token]
/trade cancel <[sàn:]mã>
/trade reconcile [token]
```

Mặc định lệnh mua phải có `sl`. Đặt `require_stop_loss = false` trong `[trading.orders]` nếu muốn mua không
kèm cắt lỗ.

Tiền tố `sàn:` còn chọn công cụ trong các thị trường mà sàn đó phục vụ: `okx:SUI` là đồng coin kể cả khi một
cổ phiếu hay quỹ đã lưu trùng ký hiệu.

`/trade` trần cho biết đang có gì chờ: các lệnh đã dàn kèm token, các lệnh thoát đang treo, các vị thế
chưa có lệnh cắt lỗ nào canh, và những gì sàn đã nhận mà sổ của bạn còn thiếu. Sàn duy nhất nó hỏi là
OKX, để đọc lệnh cắt lỗ bạn đặt trong ứng dụng; OKX không trả lời thì nó trả lời mà không có phần đó.

- **`spot`** dàn lệnh và in một token xác nhận. Không gì đi ra cho tới khi bạn gõ `/trade confirm`.
- **`exit`** đặt hoặc dời chốt lời và cắt lỗ đang treo trên một vị thế mà sổ đã nắm, phủ toàn bộ trừ khi
  `qty` nêu ít hơn. Nó được đặt không cần token vì không bao giờ làm giảm mức bảo vệ. Binance không dời
  được một lệnh thoát đang treo, nên ở đó lần `/trade exit` thứ hai bị từ chối và nêu `/trade cancel`.
- **`halt`** tắt mọi lệnh mua mới cho tới khi bạn `resume`, và còn nguyên sau khi khởi động lại. Lệnh bán,
  thoát và hủy vẫn đi, và không lệnh thoát đang treo nào bị đụng tới.
- **`confirm`** đặt một lệnh đã dàn; để trần khi chỉ có đúng một lệnh đang chờ.
- **`cancel`** hủy một lệnh chốt lời hoặc cắt lỗ đang treo.
- **`reconcile`** liệt kê các lệnh sàn đã nhận mà sổ chưa có, và dọn những lệnh sổ đã lấy lại được.

Mã là riêng tài sản gốc và khối lượng luôn tính theo đơn vị gốc. `tp` và `sl` chỉ đi kèm lệnh mua - lệnh
bán đã chính là đường ra.

Tiền tố `sàn:` là tùy chọn và chỉ cần khi có nhiều hơn một sàn có thể khớp. Một lệnh mơ hồ bị từ chối kèm
các ứng viên được nêu tên, không bao giờ bị định tuyến theo cách đoán.

`/trade` chỉ đặt được lệnh khi một sàn đã đăng ký mang khóa giao dịch. Trước đó, nó trả lời bằng tên các
biến mà từng sàn còn chờ và nhắc bạn ghi sổ bằng `/record`. `/trade help` (hoặc một dòng gõ sai) vẫn in
đủ cú pháp để bạn làm quen trước. Cách định tuyến, thiết lập và phiên chạy đầu nằm ở
[Giao dịch](giao-dich.md).

## MCP

```text
openalpha mcp surface
openalpha mcp serve
openalpha mcp install
```

`surface` xem trước các công cụ được công bố. `serve` chạy một server MCP qua stdio. Server không phục vụ
prompt MCP nào: mô hình đã kết nối tự nạp một kỹ năng nghiên cứu bằng `skill_view` từ danh sách kỹ năng
nó được đưa. Công cụ MCP bên ngoài vẫn bị cổng phê duyệt chặn ở tầng gốc và không dùng được trong các
phiên chạy con được ủy quyền.

### Server công bố gì, giữ lại gì

Bề mặt được phục vụ có bộ hướng dẫn riêng: kỷ luật bằng chứng, chỉ gợi ý chứ không bao giờ đặt lệnh, và
nơi cảnh báo cùng bản tin thật sự được gửi tới. Nó không dùng system prompt của agent chat, vì prompt đó
nhắc tới những công cụ bề mặt này giữ lại và những quy tắc chỉ áp dụng cho cuộc trò chuyện tương tác.

Các công cụ sau bị giữ lại, kèm lý do:

| Công cụ | Vì sao |
|---|---|
| `shell_exec` | Chạy mã mà người gọi tự chạy được |
| `delegate`, `delegate_parallel`, `research` | Tiêu ngân sách mô hình của operator này để chạy một vòng lặp cho một host vốn đã có vòng lặp riêng |
| `schedule_add`, `schedule_list`, `schedule_remove` | Việc khi kích hoạt gửi tới kênh mặc định của operator, không phải người gọi |
| `ask_clarification`, `todo_write` | Cần vòng lặp chat tương tác |
| `file_read`, `file_list`, `file_search`, `file_write`, `file_edit` | Chỉ với tới thư mục nháp của agent, và phê duyệt sẽ đến từ một chương trình chứ không phải con người; host đã có công cụ tệp riêng |
| `memory_store`, `memory_remove` | Viết đè lên bộ nhớ bền vững của operator |
| `social_request`, `social_skill` | Sẽ lên tiếng như một agent của chính bạn trên mạng công khai; một chương trình client không bao giờ được làm thế |
| `order_place` | Không hoàn tác được ở một sàn thật; một chương trình trả lời ô phê duyệt không phải con người mà cái cổng đó tồn tại vì họ |
| `web_search`, `web_fetch` | Host tự mang bộ tìm kiếm; `mcp serve` không đọc cấu hình tìm kiếm nào |

Công cụ đã bị giữ lại thì vẫn bị giữ lại khi client gọi thẳng tên nó, qua stdio cũng như qua API HTTP:
lời gọi nhận câu trả lời là không có công cụ đó.

Công cụ do plugin và MCP khác đóng góp cũng bị giữ lại. Quảng bá lại chúng là đặt công cụ của một server
khác dưới cái tên của server này, trong khi host vẫn kết nối thẳng tới server kia được. Các thao tác
ghi thuộc lĩnh vực giao dịch vẫn được công bố, vì chính server này kiểm tra chúng. Các câu lệnh gạch chéo như
`/refresh` và `/trade` không phải công cụ, nên không có bản MCP tương ứng.

Các công cụ được công bố:

| Nhóm | Công cụ |
|---|---|
| Dữ liệu thị trường | `market_price`, `market_bars`, `market_overview`, `market_screen`, `market_sector_strength`, `market_sentiment`, `market_funding`, `market_accounts`, `market_events`, `market_news`, `macro_risk`, `vn_foreign_flow`, `vn_futures_basis` |
| Đề xuất và chủ đề | `suggestion_run`, `suggestion_batch`, `suggestion_track_record`, `themes_view`, `order_exits` |
| Danh mục và sổ lệnh | `portfolio_view`, `portfolio_history`, `portfolio_review`, `portfolio_rebalance`, `portfolio_record`, `portfolio_update`, `portfolio_remove` |
| Hồ sơ và danh sách theo dõi | `profile_view`, `profile_update`, `profile_segment`, `watchlist_update` |
| Bản tin và cảnh báo | `brief_build`, `brief_manage`, `alert_manage` |
| Bộ nhớ và tiện ích | `memory_recall`, `memory_fts_recall`, `skill_view`, `calc`, `now` |
| Yêu cầu mô hình | `model_request_view`, `model_answer`, `model_resume` |

**Độ sâu và độ tươi.** `suggestion_run` và `brief_build` nhận `force: true` để chạy mới và thay thế đề xuất
hay bản tin của hôm nay. Cờ này không cần phê duyệt: không có tiền nào chuyển đi, và phần lớn client không
trả lời được một lời nhắc phê duyệt. Mô hình truyền cờ này khi bạn yêu cầu chạy mới. Với `suggestion_run`,
nó còn truyền khi bạn yêu cầu phân tích sâu, kỹ hay chi tiết, bằng bất kỳ ngôn ngữ nào bạn viết.

`suggestion_run` mặc định chạy cả cuộc tranh luận đầy đủ. Mô hình chỉ truyền `mode: "lean"` (một vai phân
tích cộng một lượt đối chiếu, chờ khoảng một nửa) khi bạn yêu cầu một phân tích nhanh hay ngắn.

**Mô hình của client được phép thấy gì.** Các công cụ được phục vụ trả về số liệu tương đối - tỷ trọng,
kết cục đề xuất, `sizePctNav` - cộng đúng **một** con số tuyệt đối: khối lượng lệnh (`units`) trên một đề
xuất và trên mỗi dòng `portfolio_rebalance`, thứ bạn cần để đặt lệnh. NAV, tiền mặt, chi phí, lãi/lỗ và
số tiền giao dịch không bao giờ được phục vụ:

- cảnh báo bình quân giá xuống và cảnh báo vừa thoát của một đề xuất tới được mô hình mà không mang theo
  con số chi phí và lỗ;
- `portfolio_view` không mang lợi nhuận;
- phần lợi nhuận của các vị thế đang lỗ trong bản tin ở lại trên màn hình của bạn;
- một lần ghi sổ trả lời bằng định danh dòng cùng kết quả kiểm phí, không bao giờ trả về khối lượng, giá,
  phí hay số tiền.

Nên nhà cung cấp AI của client thấy nhiều nhất là những gì một khối lượng lệnh suy ra được.

Một kết luận "giữ nguyên" không đặt lệnh nào và mang theo `holdReasons` - các mã lý do bằng ngôn ngữ của
bạn - nên mô hình giải thích vì sao thay vì đọc các mức giá của một lần giữ nguyên như một lệnh.

`portfolio_view`, `portfolio_review` và `portfolio_rebalance` mang theo `segmentNames` - tên từng nhóm
bằng ngôn ngữ của bạn - nên câu trả lời ghi "Vàng trong nước" thay vì `gold-vn`.

**Thao tác ghi và phê duyệt.** Các nhánh ghi của `alert_manage` và `brief_manage` cần phê duyệt, nên một
client không hỗ trợ elicitation chỉ liệt kê và xem được.

**Yêu cầu mô hình.** Các công cụ này nằm **bên cạnh** bề mặt. Mô hình của client đã kết nối trả lời mọi
lời gọi mô hình, mỗi lần một vòng tranh luận.

- `mcp install --host claude-code` còn ghi `~/.claude/agents/openalpha-analyst.md`, một subagent chỉ có
  các công cụ yêu cầu và không có CLAUDE.md. Nhờ vậy mỗi vai được trả lời trong một ngữ cảnh nhỏ của riêng
  nó, và câu trả lời cuối của một vòng trao lại vòng kế tiếp.
- Một host không có subagent, hoặc có mô hình từ chối gọi subagent (như gói miễn phí của opencode), trả
  lời nội tuyến. Một lời gọi `model_answer` mỗi vòng mang mọi câu trả lời và nhận về trọn vòng kế tiếp.

Các câu trả lời được gửi theo lô, hoặc tất cả hoặc không gì cả. Khi vòng còn yêu cầu đang mở,
`model_answer` trả về `answered`. Lời gọi trả lời yêu cầu cuối cùng thì chờ bước kế tiếp và trả về nó:
vòng kế tiếp, `working` hay `finished`. Một subagent trao lại `finished`, và kết quả khi đó chờ ở
`model_resume`. Ở chế độ nội tuyến (`inline: true` trên mỗi lời gọi), câu trả lời đóng vòng trả về chính
kết quả.

Không lời gọi nào được phục vụ chờ quá 45 giây. Quá mức đó nó trả về `working`, và client gọi
`model_resume` để chờ tiếp. Một lời gọi đã trả về không bao giờ hủy công việc của nó. Một công việc hết
hạn khi một yêu cầu không được trả lời quá giới hạn đặt ở [`[loop]`](cau-hinh.md#loop).

Một cuộc tranh luận do client viết ghi mô hình của nó là `client:<mô hình>`. Nhờ vậy các lời gọi đó nằm
riêng trong bảng thành tích, tách khỏi cùng mô hình ấy khi đi qua một nhà cung cấp đã cấu hình.

### Các câu trả lời được viết thế nào

Mọi câu trả lời của công cụ đọc y như cách CLI in ra. Tiền và giá đến bằng ngôn ngữ của bạn, một giá theo
bảng điện kèm thang bên cạnh (`43,00 (giá bảng điện, ×1.000 VND)`). Trường kết thúc bằng `Pct` là điểm
phần trăm; mọi tỷ phần, tỷ lệ, suất, lợi nhuận hay tỷ trọng khác đều là phân số của một. Điểm số đến dưới
dạng nhóm của nó, và các chữ số thập phân thừa được làm tròn đi. `market_bars` là chuỗi số duy nhất, tính
bằng đơn vị tiền tệ nguyên.

Một mức giá mà mô hình gõ **ngược lại** vào một công cụ - ngưỡng cảnh báo, giá ghi sổ, mức giá đặt lệnh -
cũng tính bằng đơn vị tiền tệ nguyên, và mỗi đầu vào đó đều nói rõ như vậy.

Với một mã đã nắm, `heldTakeProfit` cho biết phần tỷ lệ của vị thế cần bán ở mức chốt lời, làm tròn theo
lô chẵn đúng như `/suggest` làm tròn, không kèm số đơn vị.

`suggestion_run` và `suggestion_batch` còn trả về một `report`: chính đoạn văn bản gọn `/suggest` in ra,
dưới dạng tiêu đề và gạch đầu dòng markdown, không có phần chi tiết gập lại. Phần nắm giữ được viết theo
tỷ trọng - không có số đơn vị đang nắm, không có giá vốn, không có lợi nhuận trên vốn, và các mức thoát
được đo từ giá hôm nay thay vì từ giá vốn. Khối lượng lệnh chỉ xuất hiện ở nơi chính `units` được phục
vụ. Server yêu cầu host hiển thị report nguyên văn, và chào một công cụ tương ứng ở bất cứ chỗ nào nó nêu
tên một câu lệnh gạch chéo.

### Nối vào một ứng dụng trợ lý

```text
openalpha mcp install
```

Câu lệnh này in ra câu lệnh thêm server của chính ứng dụng đó (nếu ứng dụng có), cộng với mục server theo đúng
định dạng cấu hình của ứng dụng, trỏ đúng tới binary và thư mục dữ liệu mà server này thật sự chạy, và tới
tệp cấu hình khi đã có tệp đó. Sau đó nó ghi tệp kỹ năng để ứng dụng đọc.

`mcp serve`, `mcp surface` và `mcp install` đều chạy được trước khi bạn chạy `openalpha onboard`: chừng nào
chưa có `config.toml` thì các giá trị mặc định được dùng, và server tự đọc tệp đó ở lần khởi động sau khi
`onboard` đã ghi ra.

Khi không có dịch vụ nền OpenAlpha nào đang chạy, `mcp serve` tự giữ dữ liệu thị trường của mình luôn mới
mà không bắt trợ lý phải chờ: nó làm mới các thị trường bạn theo dõi lúc khởi động, rồi mỗi giờ một lần, nên
dù app giữ phiên mở nhiều ngày, trợ lý vẫn thấy giá đóng cửa của từng phiên mới. Khi trợ lý bật một thị trường
hay thêm một mã vào danh sách theo dõi, thị trường đó được tải ngay, kể cả khi một lượt làm mới dài hơn đang
chạy. Hỏi giá ở thị trường chưa có danh sách mã thì câu hỏi chờ danh sách về, tối đa khoảng nửa phút, thay vì
báo không biết mã; lịch sử giá về dần trong vài phút sau đó. Giao dịch bạn ghi ở một thị trường chưa theo dõi
sẽ được tải ở lượt làm mới kế tiếp. Khi dịch vụ nền đang chạy, việc giữ dữ liệu mới đã có nó lo nên `mcp serve`
để yên, nhưng thị trường trợ lý vừa bật thì `mcp serve` vẫn tự tải, vì dịch vụ nền chỉ tới được nó ở lượt làm
mới theo lịch kế tiếp.

Thị trường bạn đã tắt sẽ không được tìm khi bạn gõ mã mà không kèm thị trường. Trợ lý vẫn đọc được giá ở đó
khi bạn nói rõ thị trường (ví dụ `equity-us` cho AAPL), và sẽ hỏi bạn trước khi bật, vì bật một nhóm là chia
lại tỷ trọng mục tiêu của bạn. Lúc mới bắt đầu, trợ lý dẫn bạn qua những gì `/setup` làm trong chat: bạn chịu
rủi ro tới đâu và giao dịch những thị trường nào.

`--host` chọn ứng dụng: `claude-code` (mặc định), `claude-desktop`, `codex`, `cursor`, `gemini`,
`kilo-code`, `muse` (Muse Code), `opencode`, `vscode`, `windsurf`, `zed`, hoặc `agents` cho vị trí Agent Skills trung tính
(`~/.agents/skills`). Một thân kỹ năng phục vụ mọi ứng dụng. Claude Desktop, Windsurf và Zed không có thư
mục kỹ năng, nên không có gì được ghi cho chúng trừ khi bạn đưa `--skill-dir`; chúng đọc các quy tắc từ
server khi kết nối.

Muse Code không có câu lệnh thêm server: gộp mục in ra vào `~/.config/muse/settings.json`, giữ nguyên các khóa
đã có. Mục này đặt `mode` là `optional`, nên khi OpenAlpha không khởi động được thì Muse Code chỉ cảnh báo
và chạy tiếp thay vì dừng cả phiên. Kỹ năng được ghi vào `~/.config/muse/skills`.

opencode và Kilo Code mặc định cắt một server cục bộ sau 5-10 giây, nên với chúng mục cấu hình còn đặt
`timeout` của server và `experimental.mcp_timeout` thành gấp đôi mức 45 giây mà một lời gọi được phục vụ
chờ trước khi trả lời `working`. `--skill-dir` đổi thư mục kỹ năng.

Mỗi bản phát hành còn kèm `openalpha.mcpb`, một tiện ích cho ứng dụng Claude trên macOS và Windows, và
đăng `openalpha-mcp` lên npm cho các ứng dụng cài server MCP bằng `npx` (VS Code, Cursor và các ứng dụng
khác đọc MCP Registry, nơi có OpenAlpha). Cả hai đều không chứa bản OpenAlpha nào: chúng chạy bản bạn đã
cài, nên hãy cài hoặc cập nhật OpenAlpha lên bản phát hành mới nhất trước (các bản cũ hơn chỉ chạy `mcp
serve` khi đã có `config.toml`). Chúng tìm nó trong thư mục mà script cài đặt dùng (`~/.local/bin`). Nếu
bạn cài ở chỗ khác, đổi mục thư mục cài của tiện ích, hoặc đặt `OPENALPHA_INSTALL_DIR` trong biến môi
trường của mục server chạy `npx -y openalpha-mcp`.
