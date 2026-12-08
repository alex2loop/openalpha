# Nguồn dữ liệu

Số liệu thị trường của OpenAlpha đến từ đâu, ai trả lời khi một nhà cung cấp gặp sự cố, và vài thứ bạn có thể cần cài đặt.

Tóm tắt: mọi nhà cung cấp đều bật sẵn. Bạn không cần bật gì, cũng không cần trỏ tới địa chỉ nào. Một vài nhà cung cấp nhận một khóa tùy chọn. Muốn xem cùng chủ đề này từ phía giao dịch: [Giao dịch](giao-dich.md#dữ-liệu-thị-trường-và-đề-xuất).

## Bạn cần làm gì

Để bắt đầu, bạn không cần làm gì. Một vài nhà cung cấp nhận một khóa mà bạn có thể thêm sau:

| Nhà cung cấp | Biến | Nếu không có |
|---|---|---|
| `bls` | `BLS_API_KEY` | Không mất gì: lạm phát Mỹ vẫn đọc được. Không có khóa thì nhà cung cấp cho 25 lượt gọi mỗi ngày trên mỗi địa chỉ IP, dùng chung cho mọi chương trình sau địa chỉ đó. Có khóa thì giới hạn là 500. |
| `coingecko` | `COINGECKO_API_KEY` | Không mất gì: nó đọc được cả hai cách. Không có khóa, nhà cung cấp cho một số ít lần gọi mỗi phút theo địa chỉ IP, dùng chung cho mọi chương trình sau địa chỉ đó. Có khóa thì bạn có hạn mức riêng mỗi tháng. |
| `fred` | `FRED_API_KEY` | Bạn mất hai chuỗi chỉ FRED công bố: chỉ số đô la và VIX (mức lo sợ của thị trường), cùng dòng S&P 500 trong khối Thị trường thế giới của bản tin. Điểm vĩ mô vẫn chấm được nhưng thiếu hai yếu tố này: điểm vĩ mô Mỹ mất khoảng 30% trọng số, bối cảnh vĩ mô cho cổ phiếu VN mất 20%, vàng mất 2 trong 7 yếu tố (đô la, trú ẩn an toàn). Vì vậy những ngày đô la mạnh lên hay thị trường hoảng loạn dễ bị bỏ sót. Lợi suất, lãi suất thực và lạm phát Mỹ vẫn đọc từ `treasury` và `bls`, hai bên không cần khóa. Bạn nhận khóa bằng cách đăng ký tại [trang FRED](https://fred.stlouisfed.org/docs/api/api_key.html). |
| `sec-data` | `SEC_CONTACT_EMAIL` | Không phải khóa: SEC yêu cầu mọi người đọc cho biết ai đang gọi, nên đây là email liên hệ của bạn. Không có thì nguồn SEC tắt. Giá trị và chất lượng của cổ phiếu Mỹ đọc thành không có số liệu, công bố kết quả kinh doanh, các mục 8-K cảnh báo và giao dịch mua của người nội bộ cũng vậy. |

Lưu khóa bằng `openalpha key set <TÊN>` (hoặc ở Cài đặt > Công cụ trên trang văn phòng), rồi khởi động lại dịch vụ nền (daemon). Hoặc đặt biến trong shell hay môi trường. Đừng bao giờ ghi khóa vào tệp cấu hình. `openalpha key list` cho thấy các biến này và biến nào đã đặt.

OpenAlpha cũng đọc cùng tên đó với tiền tố sản phẩm (`OPENALPHA_FRED_API_KEY`). Biến đã đặt nhưng để trống thì coi như chưa đặt. Muốn dùng tên biến khác thì đổi tên trong `config.toml`:

```toml
[trading.sources]
coingecko = "OPENALPHA_COINGECKO_API_KEY"
```

Bên trái là mã nhà cung cấp. Bên phải là tên biến, không bao giờ là chính bí mật. Ghi tên một nhà cung cấp không nhận khóa là lỗi lúc khởi động. Chỉ câu lệnh hoặc sửa tệp mới đổi được tên biến; trang văn phòng thì không.

Nhà cung cấp thiếu khóa đơn giản là không được dùng. Dữ liệu của nó chuyển sang nhà cung cấp kế tiếp. `bls` và `coingecko` là ngoại lệ: không có khóa vẫn chạy được. Lúc khởi động, OpenAlpha ghi một cảnh báo `trading.source.skipped` nêu tên từng nhà cung cấp bị bỏ qua và biến nó cần. Muốn kiểm tra mà không khởi động gì:

```bash
openalpha doctor sources
```

Lệnh in `mọi nguồn dữ liệu đều đã có thông tin xác thực cần thiết`. Hoặc, với mỗi nhà cung cấp tùy chọn chưa đặt biến, nó in một dòng `i`. Dòng đó nêu tên biến và cho biết đặt khóa sẽ thêm được gì. Chạy không khóa là chế độ hạn chế được hỗ trợ.

Endpoint và URL feed nằm cố định trong mã. Không cài đặt nào chuyển hướng một yêu cầu sang host khác.

## Định tuyến

Mỗi loại dữ liệu, ở mỗi thị trường, có một danh sách nhà cung cấp theo thứ tự. OpenAlpha hỏi bên đầu tiên. Nếu bên đó hỏng hoặc không có gì cho mã đó, OpenAlpha hỏi bên kế tiếp. Câu trả lời dùng được đầu tiên thắng, và mỗi con số đều mang theo tên nhà cung cấp mà nó đến từ.

Có hai ngoại lệ:

- **Đọc trộn.** Vĩ mô Mỹ (các con số của cả nền kinh tế như lãi suất và lạm phát), các bảng vàng Việt Nam và danh sách giám sát của sàn (các mã mà sàn đưa vào diện theo dõi thêm) hỏi mọi nhà cung cấp rồi gộp câu trả lời, vì không bên nào có đủ hết. Khi hai bên cùng công bố một mục, thứ tự trong danh sách quyết định bên nào thắng. Vĩ mô Mỹ xếp `treasury` và `bls` lên đầu, nên bản cài không có khóa vẫn đọc được vĩ mô. Danh sách giám sát được đọc một lần mỗi lượt refresh và một lần mỗi phiên giữa hai lượt; khi một lần đọc lỗi, danh sách đầy đủ gần nhất được dùng lại và câu trả lời nói rõ đó là danh sách của phiên nào.
- **Đọc chia việc.** Với tin tức, một nhà cung cấp lo tin riêng của một mã, một nhà khác lo lần đọc toàn thị trường. Hai bên chia việc. Không bên nào là dự phòng của bên kia.

Nhà cung cấp có lần gọi gần nhất bị hỏng, hoặc đang tạm dừng (xem [Khi một nhà cung cấp hỏng](#khi-một-nhà-cung-cấp-hỏng)), bị đẩy xuống sau các bên khỏe. Không bên nào được đẩy lên chỉ vì mới trả lời gần đây.

### Ai trả lời cái gì

| Dữ liệu | Nhà cung cấp, theo thứ tự |
|---|---|
| **Cổ phiếu Mỹ** | |
| Danh sách, vốn hóa, giá trực tiếp, lịch sử ngày, cổ tức | `nasdaq` |
| Ngày công bố kết quả kinh doanh sắp tới | `nasdaq-earnings` |
| Báo cáo năm, công bố kết quả kinh doanh, các mục 8-K cảnh báo, giao dịch mua của người nội bộ | `sec-data` (đọc bảng mã và hồ sơ Form 4 từ máy chủ thứ hai của SEC, `sec`) |
| Tin tức | `google-news`, `rss` |
| **Cổ phiếu VN** | |
| Giá trực tiếp | `vndirect`, `vietcap-chart`, `entrade` |
| Lịch sử theo ngày | `vndirect`, `vndirect-index`, `vietcap-chart`, `entrade`, `vps` |
| Danh sách mã; dữ liệu cơ bản, sự kiện, dòng tiền, khuyến nghị của giới môi giới, tỷ lệ định giá | `vndirect` |
| Bảng giá trực tiếp và room ngoại | `vndirect`, `vietcap-board` |
| Báo cáo tài chính (năm đầy đủ và các quý) | `vietcap-statements` |
| Dòng tiền tự doanh | `cafef` |
| Lưu chuyển tiền tệ còn thiếu của một quý | `cafef-statements` |
| Phía mua và bán của các giao dịch trong ngày | `kbsec`, `vietcap` |
| Danh sách giám sát của sàn (trộn) | `hsx`, `ssi` |
| Thành phần rổ chỉ số (`vn30`, `vn100`) | `vietcap`, `vps-board` |
| Tỷ lệ định giá của một chỉ số (VN-Index, VN30, HNX) | `vndirect` |
| Số điểm mỗi mã đóng góp cho một chỉ số trong phiên | `vndirect-mkw` |
| Tin tức | `vndirect`, `rss` |
| **Việt Nam, toàn khu vực** | |
| Chuỗi vĩ mô | `vndirect` |
| Lãi suất điều hành và liên ngân hàng | `sbv` |
| Báo cáo hằng tháng của cơ quan thống kê | `nso` |
| **Crypto** | |
| Giá trực tiếp | `binance`, `okx`, `mexc`, `coinbase` (sàn mặc định của `crypto` đứng đầu) |
| Lịch sử theo ngày | `binance`, `bybit`, `mexc`, `coinbase`, `yahoo` |
| Bảng vốn hóa xếp hạng | `coinmarketcap`, `coinpaprika`, `coinlore`, `coingecko` |
| Tâm lý thị trường | `alternative-me` |
| Funding | `binance-futures` |
| Tin tức | `google-news`, `rss` |
| **Vàng (thế giới)** | |
| Giá trực tiếp và lịch sử | `yahoo`, `binance` |
| Positioning hợp đồng tương lai (CFTC, hằng tuần) | `cftc` |
| Tin tức | `rss` |
| **Vàng (Việt Nam)** | |
| Bảng vàng trong nước (trộn) | `giavang`, `pnj` |
| Lịch sử bảng giá | `giavang` |
| Tin tức | `rss` |
| **Không gắn với một thị trường** | |
| Vĩ mô Mỹ (trộn) | `treasury`, `bls`, `fred` |
| Tỷ giá FX | `coinbase`, `okx`, `coingecko`, `yahoo`, `er-api` |
| Lịch sử FX | `yahoo`, `coingecko`, `vietcombank` |
| Giá hàng hóa | `vndirect`, `fred-csv` |
| Tin tức cho dòng tin vĩ mô | `rss` |

Vài nguồn ít hiển nhiên làm gì:

- `vndirect` đứng đầu giá VN vì dòng giá của nó được ghi ngay khi thị trường đang giao dịch.
  - Nó không phục vụ chỉ số. Giá chỉ số đi tới `vietcap-chart`. Lịch sử chỉ số đi tới `vndirect-index`, rồi `vietcap-chart`, rồi `entrade`.
  - `vndirect-index` là lịch sử chỉ số của công ty chứng khoán, tách riêng khỏi `vndirect` để một bên hỏng không làm bên kia bị tạm dừng. Nó có mọi chỉ số mà dịch vụ nền đọc, lùi sâu nhiều năm, và giá đóng cửa của nó trùng với các nhà cung cấp khác trên mọi chỉ số đã đo.
  - `vps` đứng cuối. Nó có mặt cho các chỉ số chuẩn ETF (VNDIAMOND, VNX50...) mà `entrade` không phục vụ, để một lần bị từ chối không làm mất tất cả.
  - `vps-board` là bảng giá của VPS, máy chủ thứ hai khác với `vps`. Nó dự phòng cho `vietcap` ở hai danh sách VN30 và VN100, và chỉ trả lời khi mọi mã VN30 của nó đều nằm trong danh sách VN100 của chính nó. Danh sách VN100 của nó đã cũ khi đo, nên nó có thể không trả lời gì, khi đó các nhóm đã lưu được giữ nguyên.
- `vietcap-board` đọc cả bảng giá VN trong một lần gọi. Nó dự phòng cho `vndirect` ở cả bảng giá trực tiếp lẫn room ngoại (số cổ phiếu nhà đầu tư nước ngoài còn được mua).
- `vndirect` còn phục vụ các tỷ lệ riêng của từng chỉ số từ `/v4/ratios`.
  - Các tỷ lệ gồm P/E (giá so với lợi nhuận), P/B (giá so với giá trị sổ sách), tỷ suất cổ tức, trung bình năm năm của hai hệ số, và tỷ lệ mã nằm trên đường trung bình 50 và 200 phiên.
  - Lượt làm mới hỏi nhiều nhất một lần mỗi ngày UTC cho mỗi chỉ số. Nó lưu mỗi tỷ lệ một dòng mỗi ngày trong `series_points`. Nhờ vậy thẻ Thị trường đọc chúng mà không gọi nhà cung cấp, và dịch vụ nền tự xây lịch sử của riêng nó (giữ bằng `history_days`, mặc định 1095 ngày nếu bạn không đổi).
  - Nguồn không công bố ROE cho chỉ số. Trang tự suy ra bằng P/B chia P/E và nói rõ như vậy.
  - Với VN30 nhà cung cấp không công bố tỷ lệ mã trên đường trung bình, nên lượt làm mới tự đếm: các mã VN30 đã lưu nằm trên trung bình 50 và 200 phiên của chính chúng.
  - `/refresh equity-vn force` đọc lại các tỷ lệ ngay trong ngày.
- `vndirect-mkw` là máy chủ market-watch của công ty chứng khoán. Đây là máy chủ thứ hai, nên được tính nhịp và tạm dừng riêng khỏi `vndirect`. Với VN-Index, VN30 hoặc HNX, nó cho biết mỗi mã đã cộng hay trừ bao nhiêu điểm trong phiên.
  - Chỉ đọc khi thẻ Thị trường hỏi: nhiều nhất một lần mỗi phút khi phiên đang giao dịch, và một lần sau giờ đóng cửa, giữ đến lần mở cửa kế tiếp. Các lời gọi cùng lúc dùng chung một lượt đọc.
  - Nếu đọc lỗi thì danh sách cuối cùng được giữ lại và ghi rõ như vậy.
  - Không có gì của nó được lưu.
- `cafef-statements` không phải bên dự phòng cho `vietcap-statements`.
  - Nó chỉ được hỏi cho quý mới nhất, và chỉ khi `vietcap-statements` đã có bảng cân đối và kết quả kinh doanh nhưng chưa có lưu chuyển tiền tệ.
  - Số của nó chỉ được giữ khi lợi nhuận trước thuế lũy kế khớp với các quý đã có.
  - `vietcap-statements` thay chúng ngay ngày nó có lưu chuyển tiền tệ.
- `cafef` không phải bên dự phòng cho dòng tiền của `vndirect`. Nó chỉ công bố khối tự doanh (công ty chứng khoán giao dịch bằng tiền của chính mình), sớm hơn hai phiên. Nó chỉ được hỏi cho những phiên còn thiếu phần đó.
- `fred-csv` mang các chuỗi hàng hóa hằng tháng mà không feed hằng ngày nào có (than, gạo, thịt lợn, thép). `vndirect` mang các chuỗi hằng ngày. Hai bên không bao giờ tranh nhau một mặt hàng.
- Hai feed tin tổng hợp của Việt Nam (mục vĩ mô và đầu tư của CafeF, mục thời sự của VnExpress) đăng mọi bài nhà xuất bản có, nên một tiêu đề chỉ được giữ lại khi nó nêu một thuật ngữ kinh tế hoặc chính sách như lãi suất, tỷ giá, lạm phát, thuế quan, tín dụng hay một nghị định mới. Bộ lọc áp dụng ở mọi nơi đọc hai feed này: bản tin, dải tin vĩ mô và tin cổ phiếu Việt Nam. Crypto chỉ đọc feed tin riêng của nó, không đọc luồng tin kinh tế toàn cầu.
- `coinbase` và `okx` định giá một coin thanh toán (như USDT) so với tiền pháp định. Không có đường dự phòng từ `USDTVND` sang `USDVND`: USDT là một công cụ khác, và tỷ giá thiếu được báo chứ không đoán.
- Giá crypto đặt sàn mặc định của `crypto` lên đầu (`default_for` trong `[trading.venues.<id>]`, mặc định `binance`), khi sàn đó cũng là nhà cung cấp dữ liệu. Một kế hoạch định giá ở nơi khác sẽ báo một con số mà lệnh của bạn không khớp được.
- `mexc` dự phòng cho `binance` ở giá và đứng thứ ba ở lịch sử. Nó niêm yết những coin các sàn lớn không có. Nhưng khối lượng ở đuôi dài các coin nhỏ là kém đáng tin nhất, nên nó chỉ trả lời cho mã mà các sàn lớn từ chối.
- `okx` không niêm yết mọi coin. Coin nó thiếu bị bỏ qua, và lần bỏ qua đó không tính là một lần hỏng.
- `coingecko` phục vụ bảng vốn hóa, một tỷ giá FX và lịch sử tỷ giá đồng, không phục vụ đường giá. Vòng cảnh báo đọc giá của mọi coin đang theo dõi ở mỗi nhịp, và một nhà cung cấp tính hạn mức theo tháng sẽ tiêu hết hạn mức vào đó.

Có một loại được khai nhưng chưa có nhà cung cấp: dòng tiền ròng của ETF spot crypto. Mục `etf-flows` của `/overview crypto` báo `unavailable`. Đó là điều bình thường, không phải sự cố.

### Nguồn dữ liệu Mỹ

- **nasdaq** cung cấp danh sách niêm yết (khoảng 12.000 mã, mỗi sàn một yêu cầu và một yêu cầu cho quỹ), vốn hóa, báo giá, lịch sử ngày đã điều chỉnh chia tách và cổ tức. Lịch sử này không điều chỉnh theo cổ tức, nên ngày giao dịch không hưởng cổ tức không bị coi là điều chỉnh giá. Ngày cổ tức chỉ có cho mã niêm yết trên Nasdaq: mã NYSE (khoảng hai phần ba bảng) không có ngày không hưởng cổ tức, nên các mức giá không được chỉnh qua ngày đó và bản tin không nhắc bạn ghi cổ tức. Khi nhận cổ tức, hãy tự ghi. Giới hạn 120 yêu cầu mỗi phút là con số đã đo, không phải con số nguồn công bố: đó là tốc độ một lượt quét trọn bảng đã chạy mà không bị từ chối lần nào.
- **nasdaq-earnings** cung cấp các ngày sắp tới mà công ty Mỹ công bố kết quả kinh doanh, kèm việc công bố trước giờ mở cửa hay sau giờ đóng cửa và EPS dự báo của giới phân tích. Nguồn đọc lịch kết quả kinh doanh của Nasdaq theo từng ngày, từ hôm nay đến ba tuần tới (lịch được điền trước khoảng năm tuần, ngày xa hơn chưa có), bỏ qua cuối tuần và giữ trang của mỗi ngày vài giờ, nên một bản tin qua nhiều mã chỉ đọc mỗi ngày một lần. Một ngày mà lịch không trả lời được làm hỏng cả lần đọc và câu trả lời nói rõ như vậy: ngày thiếu sẽ bị hiểu nhầm là không có công bố. Nguồn không cần khóa, và bản web không đọc nguồn này.
- **SEC** yêu cầu người đọc để lại liên hệ, gửi qua user agent. Hãy đặt `SEC_CONTACT_EMAIL` (`onboard` sẽ hỏi, hoặc `key set SEC_CONTACT_EMAIL`); không có thì nguồn SEC tắt và giá trị, chất lượng của cổ phiếu Mỹ ghi là thiếu dữ liệu. Báo cáo năm lấy từ các bảng XBRL toàn doanh nghiệp (sáu năm đã báo cáo và năm đang chạy). Bảng cân đối được đọc đúng ngày kết thúc năm tài chính của doanh nghiệp, dù là tháng nào, và số liệu mười hai tháng gần nhất in trong báo cáo quý bị bỏ chứ không bị coi là một năm. Lợi nhuận ròng lùi về con số dành cho cổ đông phổ thông khi doanh nghiệp (PNC, Truist) chỉ ghi con số đó. Doanh nghiệp mà các bảng này bỏ sót hoàn toàn, phần lớn là doanh nghiệp nước ngoài nộp 20-F hoặc 40-F, được đọc từ hồ sơ của chính họ rồi quy ra đô la theo tỷ giá mới nhất: tăng trưởng và các tỷ lệ giữ nguyên, còn số tiền của các năm cũ dịch theo tỷ giá. Hôm nào chưa có tỷ giá thì báo cáo của họ chờ lần làm mới sau.
- **Đường cong lợi suất.** Bản đọc của Kho bạc nay in thêm chênh lệch lợi suất 10 năm trừ 3 tháng, mà nhóm cổ phiếu cân trong chỉ số vĩ mô.
- **Coinbase cho crypto.** Coinbase báo giá bằng đô la, còn sổ crypto tính bằng USDT, nên mỗi giá hoặc mỗi thanh nến được chia cho giá đô la của USDT trong cùng ngày.

### Đọc các nguồn Việt Nam

Các nguồn scrape Việt Nam (chúng đọc trang web và endpoint nội bộ, không phải feed chính thức) và các bảng vàng khá mong manh. Việc chúng bật mặc định không thay đổi điều đó:

- `vndirect`, `vndirect-index`, `vndirect-mkw`, `entrade`, `vietcap` và `vps-board` đọc các endpoint nội bộ của công ty chứng khoán, không tài liệu, không cam kết dịch vụ.
- `coingecko` cho lịch sử tỷ giá đồng bằng giá USDT tính theo đồng, một yêu cầu cho cả cửa sổ. Đây là đồ thế chỗ cho tỷ giá đô la, lệch Yahoo vài phần mười phần trăm trong 108 phiên gần nhất, và một ghi chú nói rõ điều đó ở mọi nơi nó được dùng.
- `vietcombank` đọc nguồn cấp trên website của chính ngân hàng. Nó chỉ được hỏi lịch sử FX khi `yahoo` và `coingecko` không có gì, và chỉ cho cửa sổ ngắn. Ngân hàng đặt tỷ giá một hay hai lần mỗi ngày, nên nó cho tỷ giá của ngày (trung điểm giữa giá mua chuyển khoản và giá bán), không phải giá đóng cửa của thị trường.
- `cafef` đọc chính handler của một trang tiêu dùng. Nó công bố các dòng mà giá trị với khối lượng tự mâu thuẫn nhau. Những dòng đó bị bỏ.
- `pnj` đọc endpoint của chính cửa hàng.
- `giavang` là API cộng đồng do một người vận hành.

Chúng vẫn được đăng ký. Khi một nguồn không trả lời, bạn nhận một *unavailable* có ghi rõ nguồn. Như vậy hữu ích hơn một bản cài lặng lẽ không phủ gì.

`nso` đôi khi không với tới được từ nước ngoài. Không sao. Việc `trading.macro-extract` của dịch vụ nền thử lại ở nhịp kế tiếp, và một báo cáo hằng tháng nằm trên mạng nhiều tuần.

Việc này đọc các báo cáo của cơ quan thống kê (cùng các tiêu đề về PMI và đầu tư công của Việt Nam) bằng một mô hình trong `[[model_tiers.extraction]]`, nếu không có thì dùng `[[models]]`. PMI là khảo sát hằng tháng về hoạt động kinh doanh. Việc này chỉ giữ một con số nếu trích dẫn của nó xuất hiện nguyên văn trong nguồn và con số có trong trích dẫn.

Vị thế CFTC (các nhà giao dịch lớn đang nắm hợp đồng tương lai thế nào) ra hằng tuần và có độ trễ, và báo cáo nói rõ điều đó. Nó mang ngày thứ Ba mà các vị thế được giữ, và được công bố vào thứ Sáu sau đó. Một con số mang ngày thứ Ba tuần trước là báo cáo đang nói thật về độ trễ của chính nó, không phải số đọc cũ.

## Khi một nhà cung cấp hỏng

Bạn sẽ thấy điều này ở ba nơi.

**Trên câu trả lời.** Khi một nhà cung cấp sau trả lời được, lần đọc mang một dòng kiểu "`{source}` không trả lời cho lượt đọc này nên số liệu lấy từ `{fallback}`".

Khi mọi nhà cung cấp đều hỏng, bạn thấy "Đã thử hết các nguồn cho `{kind}` nhưng không nguồn nào trả về dữ liệu dùng được". Phần đó hiện là vắng mặt kèm lý do, không được lấp bằng một phỏng đoán.

Nhà cung cấp tìm rồi mà không thấy gì (một mã bị tạm ngừng, một mã vốn hóa nhỏ không có dòng tiền ngoại) không phải sự cố và không được báo như sự cố.

**Trong `/sources`.** Lệnh chỉ liệt kê các nhà cung cấp đang tạm dừng hoặc có lần gọi gần nhất bị hỏng, mỗi bên một dòng. Khi mọi thứ bình thường, nó in một dòng duy nhất. Mỗi dòng cho biết nhà cung cấp và loại dữ liệu, `đang tạm dừng cho tới lần thử lại`, lỗi gần nhất và lần phản hồi gần nhất. Lỗi gần nhất là một trong các câu sau:

| Thông báo | Chuyện gì đã xảy ra |
|---|---|
| `quá lâu không phản hồi` | yêu cầu hết giờ |
| `bị chặn vì gọi quá nhiều` | nhà cung cấp trả mã 429 |
| `không kết nối được` | mọi lỗi HTTP khác |
| `trả về dữ liệu không đọc được` | phản hồi không phải thứ nhà cung cấp thường gửi |

Danh sách này chỉ là những gì tiến trình này nhớ. Một lần gọi dòng lệnh mới chưa có gì để báo, nên nó nói `Chưa gọi nguồn nào trong phiên này. Hãy chạy một câu lệnh đọc dữ liệu, ví dụ /price FPT, rồi hỏi lại.` thay vì tự nhận mọi thứ đều khỏe.

**Trong thời gian tạm dừng.** Sau nhiều lần hỏng, một nhà cung cấp bị bỏ qua 5 phút (xem [Giới hạn](#giới-hạn)) rồi được thử lại.

Một lần phân tích thất bại ở một loại dữ liệu (nhà cung cấp đổi định dạng) chỉ được báo cho loại đó. Nó không làm tạm dừng các loại khác của nhà cung cấp.

## Chỉ giá còn mới

Một nhà cung cấp ngừng cập nhật thì không báo lỗi. Nó vẫn trả về một cây nến (một nến trên biểu đồ giá) từ vài giờ trước nhưng mang ngày hôm nay. Vì vậy một mức giá chỉ được tính là trực tiếp khi cả hai điều sau đúng:

- nó thuộc một phiên mới hơn giá đóng cửa đã chốt gần nhất (giá đóng cửa cuối cùng của phiên đã kết thúc gần nhất), và
- nó không quá 90 phút tuổi: 30 phút để giá đóng cửa được in ra, cộng tối đa 60 phút cho một bảng giá im (giờ nghỉ một tiếng của kim loại trên CME). Trong giờ nghỉ trưa của thị trường Việt Nam, giá cuối trước giờ nghỉ đại diện cho cả giờ nghỉ.

Một mức giá trượt một trong hai phép kiểm không phải lỗi. OpenAlpha hiện giá đóng cửa đã chốt gần nhất mà nó đang giữ và nói rõ: "`{ticker}` chưa khớp giá nào mới hơn giá đóng cửa phiên gần nhất, nên bảng hiển thị giá đóng cửa đó thay vì giá trực tiếp." Nó chỉ từ chối với mã mà nó hoàn toàn không có giá đóng cửa đã lưu.

## Giới hạn

Mỗi nhà cung cấp được điều nhịp theo một tốc độ yêu cầu mỗi phút. Tốc độ đó hoặc là trần gói miễn phí mà họ công bố, hoặc, khi họ không công bố, là tốc độ mà một lượt quét toàn tập chịu được. Nhịp được áp trước mỗi lời gọi, nên một danh sách theo dõi rộng không làm chạm giới hạn của chính nhà cung cấp. Yêu cầu mỗi phút:

| Tốc độ | Nhà cung cấp |
|---|---|
| 600 | `binance`, `binance-futures`, `bybit`, `okx`, `mexc` |
| 300 | `cafef`, `vndirect` |
| 200 | `sec`, `sec-data` |
| 120 | `fred`, `nasdaq`, `vietcap-statements`, `vietcombank` |
| 60 | `cafef-statements`, `coinbase`, `coinlore`, `coinpaprika`, `entrade`, `google-news`, `hsx`, `kbsec`, `nasdaq-earnings`, `rss`, `ssi`, `treasury`, `vietcap`, `vndirect-index`, `vndirect-mkw`, `yahoo` |
| 30 | `alternative-me`, `coinmarketcap`, `fred-csv`, `giavang`, `pnj`, `vietcap-board`, `vietcap-chart`, `vps`, `vps-board` |
| 20 | `bls`, `cftc` |
| 10 | `coingecko`, `er-api`, `nso`, `sbv` |

Ba nhà cung cấp tính hạn mức theo cửa sổ dài hơn mà nhịp theo phút không diễn đạt được: `bls` theo ngày, `er-api` và `coingecko` theo tháng (bộ nối `coingecko` nhắm tới gói Demo 10.000 lời gọi mỗi tháng). Dùng bình thường thì không bên nào gần chạm:

- `er-api` đứng cuối danh sách FX.
- `bls` chỉ được hỏi tối đa một lần mỗi ngày, và hoàn toàn không được hỏi giữa hai kỳ công bố hằng tháng của chỉ số lạm phát (xem [Cache](#cache)).

`coinmarketcap` không công bố trần cho phần dùng không khóa và trả `1022` khi một người gọi ẩn danh đã dùng hết. Nó hồi lại trong vòng một phút sau khi nghỉ, và nhà cung cấp kế tiếp lấp chỗ trống.

OpenAlpha không giữ hạn mức theo ngày hay theo tháng nào của riêng nó cho lời gọi nhà cung cấp, vì các lời gọi đó miễn phí ở những gói mà nó nhắm tới. Trần chi tiêu có cho lời gọi mô hình: [Ngân sách](ngan-sach.md).

Thời gian và kích thước:

- Một yêu cầu có tổng cộng 35 giây, gồm cả chờ đến lượt và các lần thử lại. Mỗi lần thử có 10 giây, tối đa 3 lần, giãn cách tăng dần từ 0,5 giây tới 5 giây.
- Giá (`/price`, nhịp danh sách theo dõi, mỗi nhịp cảnh báo) chỉ có 1 lần thử, 8 giây, nên một nhà cung cấp chết chỉ tốn một lần chờ ngắn trước khi hỏi bên kế tiếp. Các nhà cung cấp vĩ mô Mỹ cũng chỉ có một lần thử mỗi bên, vì lần đọc phải chờ bên chậm nhất.
- Chỉ hết giờ và lỗi tạm thời (408, 425, 500, 502, 503, 504) mới được thử lại. Mã 429 chỉ được thử lại nếu nhà cung cấp nói khi nào quay lại, và khoảng chờ đó còn nằm trong phần 35 giây còn lại. Nếu không, nó được báo là bị chặn vì gọi quá nhiều, và nhà cung cấp bị tạm dừng đúng khoảng thời gian nó yêu cầu.
- Phản hồi trên 2 MiB bị từ chối.
- Một lần đọc phân trang đi theo tối đa 20 trang hoặc 120 giây. Nếu nó dừng khi trang cuối còn đầy, bạn nhận "Đây mới là phần đầu - kết quả thực tế còn nhiều hơn."
- Một nhà cung cấp bị tạm dừng 5 phút sau 3 lần hỏng liên tiếp, sau khi một nửa trong 20 lời gọi gần nhất bị hỏng, hoặc sau một phản hồi cho OpenAlpha biết khi nào quay lại.

Một số lệnh giới hạn lượng đọc:

- bảng giá hiện tối đa 12 mã một lượt;
- một lượt sàng lọc (quét tìm ứng viên) xem xét tối đa 50 ứng viên;
- một lần đọc tin trả tối đa 50 mục.

Mã bị cắt bởi một giới hạn được báo là bị cắt, không bao giờ lặng lẽ biến mất.

## Cache

Có rất ít thứ được cache, và mỗi cái đều có lý do đo được.

- **Các ngày crypto đã chốt.** Lịch sử theo ngày của các ngày trước hôm nay từ `binance`, `bybit` và `mexc` được giữ trong bộ nhớ (tối đa 8.000 mục) và chỉ tải một lần.
  - Cây nến hôm nay đang hình thành không bao giờ được dùng làm bằng chứng, nên một cửa sổ không chấm điểm khác nhau từng phút.
  - Một ngày vừa chốt chỉ tải đúng ngày đó, không tải lại 200 ngày trước.
  - Lịch sử cổ phiếu không bao giờ đi qua đường này, vì giá điều chỉnh bị sửa ngược về quá khứ: một đợt chia tách hay cổ tức sau này viết lại giá cũ.
- **Vĩ mô.** Một lần đọc vĩ mô đã trộn cho mỗi khu vực và mỗi ngày, dùng chung cho mọi thị trường chấm điểm dựa trên nó. Lần đọc mà có nhà cung cấp không trả lời thì không được giữ. Nên lượt đầu tiên trong ngày (trước khi các chuỗi Mỹ được công bố) không bao giờ thành câu trả lời của cả ngày.
- **Nhà cung cấp vĩ mô.** `treasury`, `bls`, `fred` và lãi suất tiền gửi của `vndirect` được hỏi tối đa một lần mỗi ngày (giờ UTC). Mọi lần đọc vĩ mô khác trong ngày, kể cả sau khi khởi động lại, lấy câu trả lời gần nhất đã lưu trong cơ sở dữ liệu của bạn.
  - `bls` còn được để yên khi chưa thể có kỳ lạm phát mới. Số của một tháng xuất hiện từ khoảng ngày 10 tháng sau, nên khi đã có số đó thì không hỏi lại cho tới lúc ấy.
  - Nhà cung cấp từ chối hoặc lỗi (kể cả hết lượt gọi trong ngày) được thay bằng câu trả lời đã lưu gần nhất, kèm ngày mà nó mô tả, chừng nào câu trả lời đó còn đủ mới để có nghĩa. Chỉ khi không còn gì đủ mới thì lần đọc mới báo thiếu nhà cung cấp.
  - Nếu lý do là hết lượt trong ngày thì ghi chú nói rõ điều đó, và nói rằng mai gọi lại được.
- **Bảng crypto.** Bảng xếp hạng được đọc một lần mỗi giờ và dùng chung cho mọi lần tra giá và ký hiệu.
- **Lần đọc toàn thị trường VN.** Một lượt refresh hỏi `vndirect` từng mã một, nhưng nhà cung cấp trả cả thị trường cho mỗi truy vấn. Nên bên gọi đầu tiên đọc cả cửa sổ và những bên sau lấy phần của mình. Nó sống 60 giây khi nhàn rỗi và không bao giờ quá 5 phút.
- **Các yêu cầu giống hệt nhau cùng lúc** dùng chung một lần tải trong lúc chúng còn đang chạy. Không gì được trả lời từ một lần đọc cũ.

Mỗi con số mang theo `live` hoặc `cached` cùng nhà cung cấp của nó. Trực tiếp và đã lưu là hai việc khác nhau:

- Giá, tin tức, tâm lý, funding, FX và bảng giá trực tiếp được đọc mới mỗi lần.
- Lịch sử, dữ liệu cơ bản, dòng tiền, vĩ mô và báo cáo tài chính được một lượt refresh tải về, lưu trong cơ sở dữ liệu của bạn và đọc từ đó. Nhờ vậy bằng chứng ổn định suốt một phiên.

Một lượt refresh thay cả danh sách mã của một thị trường hoặc không thay gì.

## Thời tiết trên trang văn phòng

Trang văn phòng đọc thời tiết hiện tại của thành phố từ Open-Meteo (`api.open-meteo.com`, không cần khóa), ngay từ trình duyệt của bạn. Đó chỉ là cảnh: bầu trời, mưa và ánh sáng trong văn phòng. Không gì lưu nó lại, và không đề xuất, điểm số hay bản tin nào dùng nó làm bằng chứng. Xem [Vận hành](van-hanh.md#con-phố-và-thành-phố).

## Plugin

Plugin có thể thêm một nhà cung cấp. Nó luôn được thử sau các nhà cung cấp có sẵn cho cùng dữ liệu, không bao giờ đứng đầu, và cần `plugins.allow_code = true`. Xem [Mở rộng](dev/mo-rong.md#plugin).

Bên trong: [dev/nguon-du-lieu.md](dev/nguon-du-lieu.md).
