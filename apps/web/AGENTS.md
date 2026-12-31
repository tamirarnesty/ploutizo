# Web app

Before building or changing UI, read [packages/ui/AGENTS.md](../../packages/ui/AGENTS.md):
it says how to compose and customize `@ploutizo/ui`.

## Pages and areas

A page lays out areas. An area is a part that loads and fails by itself: a card,
a table, a settings section.

- **Page:** layout, and state its areas share, such as which dialog is open. It
  wraps each area in `AreaBoundary`.
- **Area:** reads its own data, offers the actions on it, and draws it. Wrap
  what needs the data in `LoadedArea`, which draws the loading and failed states
  and hands over the data only once it has loaded.

`MerchantRulesSettings` (page) and `MerchantRulesList` (area) in
`src/components/settings` are the example to copy.

An area that waits on several requests, or whose table draws its own loading
rows, uses `hasLoadFailed` and `LoadError` directly. Move an area's logic into a
hook beside it once there is real logic to move, not to rename data hooks.

## Failures on a page

| What fails | What shows it |
| ---------- | ------------- |
| A request | The area that reads the query, through `LoadedArea`, `LoadError` or its own message. Loaders use `loadForPage`, so a failed request never fails the page |
| One area, unexpectedly | `AreaBoundary` around each independent area: a card, a table, a settings section, the content of a dialog or sheet |
| A page, unexpectedly | `PageError`, the router's default. The sidebar and top bar stay |
| The frame itself, or a page without it, like sign-in | `ErrorBoundary`, full screen, set as the route's `errorComponent` |

A boundary only catches what its children throw while drawing, so work out an
area's data in the component inside it, not in the page around it.

## Error messages

1. Never fail silently, and don't say "saved" or "deleted" until the server
   agrees.
2. Say what failed, then what to do. Mention the connection only when the
   request may not have got through.
3. Never show raw error text, codes or field ids.
4. Put the message where the person is looking: a field's error under the
   field, a form's error beside its Save button, a list's error where the list
   would be.
5. Use a toast only when there is no such place, through `showFailureToast`. An
   error toast stays until it's dismissed. A list change passes its words to
   `useOptimisticListMutation` as `failureMessage`.
6. One failure, one message.
7. Offer "Try again" as a button wherever trying again can work, and keep the
   button in place while it tries.
8. Keep what is already there: typed values, and data that loaded earlier.
9. A failed load or search never looks like an empty one.
10. Errors are announced to screen readers, and colour is never the only sign.
    Use "Couldn't" and "Try again", with no "please", "sorry" or jokes.

## Interface text

Write text the way it reads on screen, in JSX and in strings alike:

- Type the character itself, never an HTML entity: `Couldn't`, not
  `Couldn&apos;t`. Entities only work in JSX; in a string they show up literally.
- Use straight quotes and apostrophes (`"`, `'`), not curly ones.
- In JSX, put a character that can't be typed there in a string: `{'<'}`.
- Escape a character that can't be seen: `{'\u00A0'}`.
