# Rozhok/ Session price

Shows an estimated Session cost in USD and rubles in the chat's **Session panel** (the floating panel opened from the button in the chat header, to the right of the transcript).

## What it shows

- The Session's estimated API price in USD with two decimals, with an approximate ruble value (no decimals) to its right.
- On a narrow screen (phone width, up to 767px) a single compact one-line block with the current Session price is shown on the second line of the chat header, to the right of the View tabs: a small colored `x1`/`x2` tag followed by USD and rubles side by side (`0.06 $ ≈ 5 ₽`). The tag is green on the off-peak rate and orange when the peak rate doubles the price. The block is compact and does not include the monthly total.
- On a desktop-width screen, the composer status strip below the chat adds a compact colored `x1`/`x2` tag and the current Session price in USD (no rubles). On phone widths that status item is hidden and only the header tag is shown.
- On that narrow screen the panel toggle button (the list icon) is hidden; tapping the price block opens and closes the Session panel. The block should always be treated as the second header line, on the right, vertically centered with the View tabs.
- The phone's Session panel opens with the same contents as on desktop, including the monthly total and the other panel sections. Only the header entry is compact on a phone.
- A compact muted block in the top-right corner of the Session panel shows the estimated calendar-month total across all Sessions: an English short month label (for example `dec:`) to the left of two stacked lines, USD with one decimal and rubles without decimals. It has no border and its height does not exceed the Session price line.
- Before the Subagents section, a peak-price block shows the next 24 hours as a bar: green is off-peak and solid safety-orange (`#FF7900`) windows are DeepSeek's 2× peak rate, with a marker at the current time. A small label on the bar shows when the next rate period starts, in Moscow time; it starts at the left edge of the segment the next period begins with. When that start has no room on the bar (for example during a weekend), the hint appends its weekday and time instead. Under the bar a framed `x1`/`x2` tag is followed by either the time until the next peak (`до пика осталось 1ч35мин`) or the time left in the current peak (`пик ещё 1ч20м`).
- Hovering or focusing the card reveals the cache saving, the no-cache estimate, peak/off-peak call counts, the exchange rate, and unpriced-call count.
- The current-session permission trigger above the composer (the "Full access" badge and its logo) is hidden. The permission can still be changed with `/permission` or from the default-session permission setting.
- While the plugin is enabled, the Environment section and a few detailed labels inside the dsh-context card are hidden: its section heading, the context usage percentage, the Delta/Timeline row, and the subagent footer count. The rest of the Session panel stays visible. Turn the plugin off to restore everything.
- The separator lines between the Session panel blocks below the price are removed; only the line directly under the price remains. The gaps between those lower blocks are also slightly tighter, while the first gap under the price stays unchanged.

## Pricing and exchange rate

- Prices are USD per million tokens for DeepSeek routes known to the plugin; DeepSeek peak windows (Beijing time, Monday–Friday 09:00–12:00 and 14:00–18:00, which is Moscow time 04:00–07:00 and 09:00–13:00) use 2× the off-peak rates. The peak block uses the same windows.
- The dollar/ruble rate is fetched by the Host from the CBR daily feed (`cbr-xml-daily.ru`), plus a 3% markup, and cached for six hours. If the feed is unavailable, the card falls back to the bundled marked-up rate.
- The value is an estimate, not a bill. Routes without a known price are marked with `*` and shown as unavailable when no priced calls exist.
- The Session card estimates only the current Session; subagent Sessions have their own cards. The monthly block sums all Sessions, including subagent Sessions, and skips fork-inherited events so they are not counted twice.

## Installation

Clone the repository and install the local dependency:

```bash
git clone https://github.com/3-14Rozhok/session-price.git
cd session-price
pnpm install --prod --ignore-workspace
```

In DSH Web open **Plugins → Add plugin → Local directory** and select the cloned `session-price` directory. A self-contained archive with `node_modules` is attached to the [latest GitHub release](https://github.com/3-14Rozhok/session-price/releases/latest). See [TRANSFER.md](TRANSFER.md) for moving the plugin to another container.

## Configuration

No configuration is required. Turn the bundle off in **Plugins** to remove the card.
