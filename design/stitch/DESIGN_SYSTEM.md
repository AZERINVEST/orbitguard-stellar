## Brand & Style

This design system is engineered for institutional crypto treasurers, protocol engineers, and autonomous AI agent operators managing delegated policy vaults on Stellar Testnet. The interface must evoke absolute operational trust, cryptographic precision, and real-time situational awareness—eliminating visual noise so critical spending caps, agent permissions, and Soroban RPC receipts are immediately legible.

The aesthetic blends **Minimalism** with **Glassmorphism** and **High-Contrast Dark Mode**:
- **Minimalism:** Generous whitespace, strict typographic hierarchy, and zero decorative clutter.
- **Glassmorphism:** Elevated slate glass surfaces (`#0B1222`) layered over a deep space obsidian/navy canvas (`#050914`), separated by crisp 1px borders (`#1E293B`).
- **High-Contrast Dark Mode:** Electric orbital cyan (`#00E5C3`) and warm amber (`#FFB800`) cut through the dark canvas to highlight live on-chain telemetry and financial thresholds without fatiguing the eye during extended monitoring.

## Layout & Spacing

This design system uses a **12-column fluid grid** with generous breathing room to prevent dense financial and cryptographic data from feeling claustrophobic.

- **Desktop (`>=1280px`):** 12-column grid with `2rem` outer margins and `1.5rem` gutters. Primary vault telemetry spans 8 columns, paired with a 4-column live RPC receipt feed.
- **Tablet (`768px–1279px`):** 8-column grid with `1.5rem` margins and `1.25rem` gutters. Side-by-side policy panels stack into full-width rows.
- **Mobile (`<768px`):** 4-column grid with `1rem` margins and `1rem` gutters. Multi-column metric cards collapse into a single vertical stack with `1rem` (`space-md`) vertical gaps.

## Elevation & Depth

Visual hierarchy is conveyed through **Glassmorphism** and **Low-Contrast Outlines** rather than heavy drop shadows:
- **Base Canvas (`#050914`):** The deepest layer, representing the application background.
- **Elevated Slate Glass (`#0B1222` at 85% opacity with `backdrop-filter: blur(12px)`):** Used for policy cards, agent drawers, and telemetry panels, bounded by a crisp 1px `#1E293B` border.
- **Interactive / Active States:** Hovering or focusing an interactive surface brightens the 1px border to `#334155` or `#00E5C3` (for primary actions), accompanied by a subtle, diffused `0 0 20px rgba(0, 229, 195, 0.08)` ambient glow.

## Components

- **Buttons:** Primary actions use `#00E5C3` fill with `#050914` bold text (`Space Grotesk` or `Inter`, `0.5rem` radius). Secondary actions use transparent backgrounds with a 1px `#1E293B` border and `#F8FAFC` text. Destructive/Freeze Vault actions use `#EF4444` with a subtle crimson border.
- **Chips & Status Badges:** Compact `0.25rem` radius pills using `JetBrains Mono` (`label-sm`). `ALLOWED` / `VERIFIED` states use `#10B981` text on a 10% emerald tint; `BLOCKED` / `FROZEN` states use `#EF4444` on a 10% crimson tint; `CAP WARNING` uses `#FFB800` on a 10% amber tint.
- **Lists (RPC Receipts & Agent Policies):** Rows separated by 1px `#1E293B` dividers with generous `1rem` (`space-md`) vertical padding. Stellar addresses and transaction hashes are truncated cleanly with a one-click copy icon.
- **Checkboxes & Radio Buttons:** 1px `#334155` borders on `#050914` backgrounds; checked states fill with `#00E5C3` and a `#050914` checkmark.
- **Input Fields:** `#050914` recessed backgrounds with 1px `#1E293B` borders, `0.5rem` radius, and `JetBrains Mono` for XLM amounts and Stellar public keys. Focus rings use `#00E5C3`.
- **Cards:** `#0B1222` slate glass with `0.75rem` radius, 1px `#1E293B` border, and `1.5rem` (`space-lg`) internal padding.
- **Domain-Specific Components:**
  - **Policy Cap Meter:** A sleek horizontal progress bar tracking spent vs. delegated XLM, transitioning from `#00E5C3` to `#FFB800` at 80% utilization and `#EF4444` at 100%.
  - **Soroban RPC Receipt Drawer:** A slide-over glass panel displaying raw contract invocation parameters, ledger sequence, and fee breakdown in `JetBrains Mono`.