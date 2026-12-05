# components/ui

Dumb, reusable primitives. Check here before writing any UI. They may not import `features/`, `lib/api`,
`lib/store` or `lib/seed` (ESLint enforces it), and colours come from `@theme` tokens, never hex literals.
Pages in `src/app/**` may not use a raw `<button>`, `<input>` or `<select>`: use the primitive.

| Primitive                                  | Use it for                                                                                                                        |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `Button`, `LinkButton`                     | Primary / ghost / danger actions and links styled as buttons.                                                                     |
| `TextButton`, `IconButton`                 | Quiet text action; icon-only round button (name required).                                                                        |
| `Field`                                    | Label + control + hint. Default links the label to one control; `group` renders a fieldset/legend for pickers, chips and swatches. |
| `TextInput`, `Select`, `AmountInput`       | Controls. Inside a `Field` they pick up the id and hint automatically.                                                            |
| `SegmentedControl` + `SegmentedPanel`      | Two-or-more way switch as ARIA tabs (arrow keys). Wrap the controlled content in `SegmentedPanel` with the same `id`.              |
| `Switch`                                   | On/off setting.                                                                                                                   |
| `ChipGroup`                                | Toggle chips: `solid` (forms), `tag` (filters), `icon` (round icon choices). Single or multi choice via `selected`.               |
| `RadioCards`, `ChoiceRow`                  | Radio choice drawn as cards (inside `Field group`); full-width pick-from-list row.                                                |
| `SwatchPicker`                             | Gradient colour choice.                                                                                                           |
| `ProgressBar`                              | Progress; give `label` when the value matters to screen readers.                                                                  |
| `Card`                                     | Soft surface (was `Sheet`).                                                                                                       |
| `ListRow`, `KeyValueList`                  | Divided list rows; label/value rows (was `Rows`).                                                                                 |
| `Banner`, `Pill`, `Empty`                  | Notices, status chips, empty states.                                                                                              |
| `Page`, `PageHead`, `Section`              | Page frame, heading with back link, titled block.                                                                                 |
| `Dialog`, `Drawer`                         | Modal on native `<dialog>`: focus trap, Escape, backdrop click. `Drawer` is the mobile bottom sheet.                              |
| `ActionTile`                               | Icon + label action: `tile` (asset/pocket pages) or `round` (dark header). Link, button or locked.                                |
| `Deck`                                     | Swipeable card rail (import from `@/components/ui/Deck`).                                                                         |
| `Success`                                  | Animated success mark.                                                                                                            |
| `Spinner`                                  | Waiting for the server (a read that has no data yet).                                                                             |

Domain components (`SourcePicker`, `Invoice`, `Receipt`, `Blocker`, `TxRow`, cards) live in `src/features/*`.
