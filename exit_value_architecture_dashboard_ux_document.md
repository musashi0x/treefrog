# Tài Liệu Kiến Trúc & Thiết Kế UI/UX — Exit Value (MVP 2 Tuần)

**Dự án:** Exit Value — Công cụ đo giá trị bán thực tế, phát hiện rút thanh khoản và tối ưu thoát lệnh cho token long-tail trên Solana.  
**Bối cảnh:** Bản thiết kế MVP 2 tuần phục vụ hackathon Solana x CoinGecko (hạn nộp `15/12/2026`).

---

## Phần 1: Bản Architecture (`docs/architecture.md`)

### 1.1. Nguyên Tắc Thiết Kế Cốt Lõi
* **Tốc độ phản hồi dưới 3 giây:** Quét danh mục token của ví, tính `Paper Value` và `Real Exit Value` đủ nhanh cho buổi demo trực tiếp.
* **Chống đứt gãy rate-limit:** Mọi dữ liệu giá spot, thông tin pool và sự kiện thanh khoản đều đi qua lớp cache có thời gian sống (`TTL`) rõ ràng.
* **Hiển thị minh bạch token kẹt thanh khoản:** Token không có route swap hoặc trượt giá quá lớn phải được hiển thị kèm trạng thái cảnh báo thay vì bị ẩn mất.
* **Tách bạch đọc dữ liệu và ký giao dịch:** Backend chỉ tổng hợp dữ liệu và trả về `quote` / `transaction` chưa ký; ví người dùng tự ký và gửi giao dịch on-chain.

### 1.2. Sơ Đồ Kiến Trúc Hệ Thống

```text
+-----------------------------------------------------------------------+
|                       CLIENT (Next.js App Router)                     |
|  - Wallet Address Input / Solana Wallet Adapter (Phantom, Solflare)   |
|  - "Khoảnh khắc Wow" Hero: Paper Value vs. Real Exit Value            |
|  - Token Breakdown Table + Drain Radar + Smart Split Simulator        |
+-----------------------------------+-----------------------------------+
                                    | HTTPS (JSON)
                                    v
+-----------------------------------------------------------------------+
|                    NEXT.JS ROUTE HANDLERS (Serverless)                |
|  - POST /api/portfolio/exit-value                                     |
|  - GET  /api/pools/[poolAddress]/drain-radar                          |
|  - POST /api/exit/smart-split                                         |
|  - POST /api/exit/swap-tx                                             |
+--------+--------------------------+--------------------------+--------+
         |                          |                          |
         v                          v                          v
+-----------------+      +---------------------+      +-------------------+
| Upstash Redis   |      | Helius DAS API      |      | CoinGecko Onchain |
| (Cache & Lock)  |      | (getAssetsByOwner)  |      | (Price, Pools,    |
+-----------------+      +---------------------+      |  liquidity_events)|
                                                       +---------+---------+
                                                                 |
                                                                 v
                                                       +-------------------+
                                                       | Jupiter Swap V2   |
                                                       | (/order, /execute)|
                                                       +-------------------+
```

### 1.3. Thành Phần & Giới Hạn Vận Hành

| Thành phần | Chức năng chính | Chiến lược kiểm soát giới hạn |
| :--- | :--- | :--- |
| **Next.js Frontend** | Giao diện dashboard, hỗ trợ dán địa chỉ ví xem ngay hoặc kết nối ví để ký lệnh thoát hàng. | Cung cấp sẵn 3 ví mẫu (`Demo Wallets`) đã được warm cache. |
| **Helius DAS API** | Gọi `getAssetsByOwner` để lấy toàn bộ SPL Token & Token-2022 có số dư `> 0` chỉ trong 1 lần gọi. | Lọc bỏ NFT (`decimals === 0`) và giới hạn tối đa **25 token** mỗi lần quét. |
| **CoinGecko Onchain API** | Lấy giá spot theo lô (`/onchain/simple/networks/solana/token_price/{addresses}`), danh sách pool (`/tokens/{address}/pools`), và sự kiện rút thanh khoản (`/pools/{pool_address}/liquidity_events` cho PumpSwap & Meteora DAMM v2). | Gom batch tối đa 30 token/lần; fallback sang biến động `reserve_in_usd` với các DEX khác. |
| **Jupiter Swap V2 API** | Tính đầu ra thực tế (`outAmount`) sau trượt giá và phí route khi bán toàn bộ hoặc từng phần token sang `USDC` / `SOL`; tạo giao dịch swap. | Gọi song song có giới hạn concurrency; gắn nhãn `NO_ROUTE` nếu không có đường thanh khoản. |
| **Upstash Redis** | Lưu cache dữ liệu để tránh lỗi `429 Too Many Requests` và tăng tốc độ phản hồi khi demo. | Spot & Pools `TTL = 60s`; Liquidity Events `TTL = 120s`; Portfolio scan theo ví `TTL = 30s`. |

### 1.4. Công Thức & Logic Nghiệp Vụ

1. **Paper Value (Giá trị trên giấy):**
   $$\text{Paper Value}_i = \text{Balance}_i \times \text{Spot Price USD}_i$$
   Tổng giá trị trên giấy là tổng $\text{Paper Value}_i$ của các token được phân tích trong ví.

2. **Real Exit Value (Giá trị bán được thật):**
   * Gọi Jupiter quote để bán toàn bộ `Balance_i` sang `USDC` (hoặc quy đổi `SOL` sang USD).
   * Nếu có route hợp lệ: lấy `outAmount` thực tế sau khi đã trừ price impact và phí pool.
   * Nếu không có route (`No route found`) hoặc trượt giá vượt mức an toàn (`priceImpactPct > 0.95`): đặt $\text{Real Exit Value}_i = \$0$ và gắn trạng thái `ILLIQUID / TRAPPED`.

3. **Liquidity Haircut (Mức hao hụt thanh khoản):**
   $$\text{Liquidity Haircut (\%)} = \frac{\text{Paper Value} - \text{Real Exit Value}}{\text{Paper Value}} \times 100$$

4. **Smart Split Exit (Chia nhỏ lệnh thoát):**
   * Mô phỏng 3 phương án: **1 lệnh (100%)**, **Chia 4 lệnh (25%)**, **Chia 10 lệnh (10%)**.
   * Dùng `volume_24h` và `reserve_in_usd` của pool từ CoinGecko để ước tính khoảng cách thời gian giữa các đợt bán nhằm hạn chế tác động giá nối tiếp:
     $$\text{Interval (phút)} = \text{clamp}\left(\frac{\text{Chunk USD}}{\text{Volume}_{24\text{h}} / 1440} \times 0.5,\ 5,\ 60\right)$$

### 1.5. Cấu Trúc Thư Mục Đề Xuất (`src/`)

```text
src/
├── app/
│   ├── page.tsx                               # Trang chính: Khoảnh khắc Wow + Bảng phân rã token
│   └── api/
│       ├── portfolio/exit-value/route.ts      # Pipeline Helius + CoinGecko + Jupiter
│       ├── pools/[poolAddress]/drain/route.ts # Kiểm tra sự kiện rút thanh khoản
│       └── exit/smart-split/route.ts          # Tính toán chia nhỏ lệnh thoát
├── lib/
│   ├── helius.ts                              # Lấy danh sách & số dư token qua DAS API
│   ├── coingecko.ts                           # Batch price, pools, liquidity_events
│   ├── jupiter.ts                             # Quote, price impact, swap transaction
│   ├── redis.ts                               # Cache wrapper với Upstash Redis
│   └── exit-math.ts                           # Tính Haircut, trạng thái Illiquid, Smart Split
└── components/
    ├── WowHeroCards.tsx                       # 2 thẻ số đối lập + thanh Haircut + Demo wallets
    ├── TokenExitTable.tsx                     # Bảng chi tiết từng token & cảnh báo rút thanh khoản
    └── SmartSplitDrawer.tsx                   # Panel so sánh chia lệnh & nút ký giao dịch
```

---

## Phần 2: Thiết Kế Dashboard & UX Cho "Khoảnh Khắc Wow"

### 2.1. Mục Tiêu 10 Giây Đầu Tiên
Ngay khi người dùng dán địa chỉ ví hoặc bấm chọn một ví mẫu, giao diện phải làm nổi bật **sự chênh lệch thực tế** giữa số tiền hiển thị theo giá spot trên giấy và số tiền có thể rút về thực sự nếu thoát vị thế ngay lập tức — kèm lời giải thích rõ ràng về độ sâu pool, trượt giá, hoặc tình trạng rút thanh khoản.

### 2.2. Bố Cục 4 Tầng Trên Màn Hình Chính

#### Tầng 1: Thanh Điều Hướng & Nhập Ví Tức Thì
* **Ô nhập địa chỉ ví** đặt nổi bật để xem ngay ở chế độ đọc (không bắt buộc connect ví trước).
* **Nút Connect Wallet** ở góc trên bên phải để bật chức năng ký lệnh swap thật.
* **3 nút Demo Wallets** đặt ngay dưới ô nhập (ví dụ: *"Heavy Meme Bag"*, *"Drained Liquidity Pool"*, *"Long-Tail Portfolio"*) giúp trải nghiệm nhanh không cần tự tìm địa chỉ ví.

#### Tầng 2: Hero "Khoảnh Khắc Wow" (Hai Thẻ Số Đối Lập)
Đặt 2 thẻ số lớn cạnh nhau ở phần đầu trang:
* **Thẻ Trái — Paper Value (Trên giấy):**
  * Hiển thị con số lớn (ví dụ **`$12,400`**) cùng chú thích: *"Tính theo Spot Price × Số dư (như ví & tracker truyền thống)"*.
* **Thẻ Phải — Real Exit Value (Bán được thật):**
  * Hiển thị con số lớn nổi bật với sắc đỏ/cam cảnh báo (ví dụ **`$4,100`**).
  * **Nhãn chênh lệch:** **`-$8,300 (-66.9% Liquidity Haircut)`** để nhấn mạnh phần giá trị bốc hơi do thanh khoản mỏng.
  * **Thanh so sánh Haircut:** Trực quan hóa tỷ lệ giá trị thực sự rút được so với phần bị hao hụt do trượt giá và thiếu thanh khoản.

#### Tầng 3: Bảng Phân Rã Từng Token (Token Breakdown & Drain Radar)
Mặc định sắp xếp theo **mức hao hụt USD từ cao xuống thấp**, gồm 5 cột:
1. **Token & Balance:** Logo, symbol/tên token và số dư hiện có trong ví.
2. **Paper vs. Exit:** Giá trị trên giấy, giá trị bán thực tế và `% Price Impact` (ví dụ `Impact -58.4%`).
3. **Pool & Drain Status:** Tên DEX (`PumpSwap`, `Meteora DAMM v2`, `Raydium`...), độ sâu pool (`Liquidity`), và cảnh báo đỏ **`Liquidity Drained`** nếu phát hiện các lệnh `remove` thanh khoản lớn gần đây.
4. **Trạng thái thanh khoản:** Gắn nhãn rõ ràng **`Trapped / No Route`** hoặc **`$0 Real Exit`** đối với các token mất route hoặc trượt giá cực lớn thay vì giấu đi.
5. **Hành động:**
   * **`Smart Split`**: Mở bảng tính chia nhỏ lệnh khi `Price Impact` cao.
   * **`Exit Now`**: Thực hiện swap 1 lần qua Jupiter.

#### Tầng 4: Panel "Smart Split Exit" (Mô Phỏng & Thực Thi)
Khi bấm `Smart Split` trên một token có độ sâu pool hạn chế, hiển thị bảng so sánh 3 lựa chọn:
* **Bán 1 cục (100% ngay):** Giá trị USD dự kiến và `% trượt giá`.
* **Chia 4 lệnh (25% / lệnh):** Giá trị USD ước tính, khoảng cách thời gian gợi ý giữa các lệnh và **số USD tiết kiệm thêm được**.
* **Chia 10 lệnh (10% / lệnh):** Dành cho vị thế lớn so với thanh khoản pool.
* Cho phép người dùng chọn phương án và thực thi từng bước qua ví Solana của mình.

### 2.3. Ngôn Ngữ UX & Trạng Thái Giao Diện
* **Thuật ngữ trực diện, dễ hiểu:** Ưu tiên các cụm từ rõ nghĩa như **`Trên giấy`**, **`Bán được thật`**, **`Hao hụt thanh khoản`**, **`Rút thanh khoản gần đây`**, **`Kẹt thanh khoản`**.
* **Màu sắc phân tầng rõ ràng:** Dùng tông xanh cho phần giá trị bán được thực tế và phần tiết kiệm thêm từ `Smart Split`; dùng tông đỏ/cam cho `Haircut` cao, `Price Impact` lớn và cảnh báo rút thanh khoản.
* **Trạng thái đầy đủ:** Có skeleton loading khi quét ví, thông báo rõ ràng khi ví không có token hoặc không có route swap, và xác nhận rõ ràng trước khi ký giao dịch on-chain.