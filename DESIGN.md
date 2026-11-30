# Design System: Supplier Saarthi – Vintage Notebook UI (Bahi-Khata Ledger)
**Stitch Project ID:** `projects/5687999134267529385`  
**Stitch Design System Asset:** `assets/b69c414d0fea418293a6dfa56f909595` (`Bahi-Khata Ledger`)

---

## 1. Visual Theme & Atmosphere
This design system serves **Supplier Saarthi**, a voice-first supplier accountability ledger built for Indian kirana store owners. The interface evokes the familiarity, trust, and permanence of a traditional *bahi-khata* (cloth-bound ruled account book), transforming digital supplier tracking into a tactile, grounded experience.

The visual language blends **Tactile / Paper Craft** aesthetics with **Minimalist** structural clarity. Aged parchment surfaces, faint horizontal ruled lines (`32px` baseline rhythm), and ink-stamped status indicators create an authentic ledger atmosphere without sacrificing speed or legibility on noisy shop floors.

---

## 2. Color Palette & Roles

| Descriptive Name | Hex Code | Functional Role |
| :--- | :--- | :--- |
| **Warm Wood Desk** | `#4a311e` → `#24160b` | Desktop outer viewport frame behind the ledger sheet |
| **Aged Parchment Canvas** | `#f4e8d1` | Main application background with `32px` horizontal ruled lines |
| **Header Parchment** | `#f7ecd6` → `#efe0c1` | Top header bar, sidebar rail, and mobile bottom navigation |
| **Cream Paper Surface** | `#fcf6e8` | Level 1 cards, form containers, and ledger rows |
| **Sepia Ink (Primary Text)** | `#332012` / `#29170a` | Primary headings, numbers, and body copy |
| **Muted Sepia Ink** | `#735740` | Secondary labels, timestamps, and helper captions |
| **Parchment Rule & Border** | `#d4bc96` / `#cbb38d` | Card borders, input strokes, and horizontal ledger dividers |
| **Terracotta Ink (Primary)** | `#a34824` (hover `#873819`, dark `#6f2b11`) | Primary CTAs, active sidebar/tab states, and voice mic trigger |
| **Olive-Sage Ink (Secondary / Settled)** | `#4f7333` / `#446829` (tint `#e8f0df`) | Confirm actions, Paid/Resolved stamps, WhatsApp Share, Online pill |
| **Warm Ochre Ink (Promise / Partly)** | `#b8761a` (tint `#fdf0d5`) | Supplier promises, partly paid chips, warning indicators |
| **Brick Red Ink (Shortage / Unpaid)** | `#b23426` / `#ba1a1a` (tint `#fbe3df`) | Shortages, damages, unpaid balances, and error states |

---

## 3. Typography Rules
* **Headlines (`Newsreader` / Serif stack):** `"Newsreader", "Georgia", "Palatino Linotype", serif` — used for screen titles, shop branding, and ledger KPI figures (`20px–36px`, weights `600–800`, tight `-0.01em` tracking).
* **Body & Labels (`Work Sans` / Clean Sans stack):** `"Work Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif` — used for form inputs, table rows, status chips, and Hindi/Hinglish transcripts (`14px–16px`, `tabular-nums` for aligned quantities and `₹` amounts).

---

## 4. Layout & Elevation
* **Full-Viewport Edge-to-Edge Ledger:** The authenticated notebook shell occupies **100% of the viewport width** (`width: 100%`, `min-height: 100dvh`) with no narrow centered container and no dark outer margins around the parchment.
* **Desktop (`>= 1024px`) & Tablet (`768px–1023px`):** Full-width sticky parchment top header (`Supplier Saarthi`, shop badge, `Online` status pill, `Bahar` logout, and `EN` / `हिन्दी` lever toggle), realistic left-edge spiral wire binding rail (`38px` desktop, `28px` tablet), persistent left ledger sidebar (`210px` desktop, `176px` tablet), and full-width expanding content area (`content-area`) with subtle double vertical sepia margin lines.
* **Mobile (`< 768px`):** Full-viewport width, compact top header, narrow scaled left spiral binding rail (`18px`), single-column touch-friendly cards (`>= 56px` touch targets), and sticky parchment bottom navigation bar.
* **Depth & Shadows:** Tactile paper layering using `1px–1.5px` `#d4bc96` borders and warm ambient shadows (`0 2px 6px rgba(51, 32, 18, 0.08)`).

## 5. Physical Spiral Binding & Margin System
* **Reusable `NotebookBinding` Component (`.notebook-binding`):** Rendered inside the shared shell (`base.html`) and auth ledger card (`auth_base.html`) along the left edge:
  * **Binding Spine:** Subtle warm dark-brown leather/cardboard backing edge (`#4c301c` → `#7a5233`).
  * **Punched Holes:** Crisp recessed parchment perforations (`#2a180c` inner shadow, `#e6d5b8` rim).
  * **Helical Wire Loops:** Continuous antique brass/bronze angled double-wire loops (`#3b2212` outline, `#9d6f40` bronze body, `#f2d8ae` metallic highlight, and soft drop shadow) passing cleanly through each punched hole.
  * **Non-Interactive & Clipped-Safe:** `pointer-events: none`, `aria-hidden="true"`, extending full page height without overlapping header, sidebar, or content.

---

## 5. Component Stylings (Adapted from Stitch + 21st.dev)
* **Status Badges (`21st.dev` `diceui/status` id `25393`, restyled):** Pill-shaped ink stamps with pulsing dot indicator (`Online`, `OPEN`, `DISPUTED`, `RESOLVED`, `PAID`, `PARTLY_PAID`, `UNPAID`) using olive, ochre, and brick-red semantic tints.
* **Timeline (`21st.dev` `cubby-ui/timeline` id `28295`, restyled):** Vertical chronological ledger rail (`2px` `#d4bc96` connector line) with circular status nodes, dated headings, and ruled event cards for **Supplier Timeline** and **Activity Log**.
* **Buttons:** Terracotta primary (`#a34824` with `#6f2b11` bottom edge), olive green confirm/WhatsApp (`#4f7333`), and cream paper secondary (`#efe0c1`).
* **Inputs & Forms:** Cream paper (`#fcf8ee`), `1.5px–2px` `#cbb38d` border, terracotta focus ring, and `56px` height on auth/mobile touch inputs.
