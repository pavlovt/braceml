---
'@braceml/core': patch
'@braceml/vue': patch
'@braceml/angular': patch
---
Follow-up to the fixes of the audit of 2026-12-20 (found in review). angular: `input maxlength={n} [(ngModel)]="v"` (and `minlength`, and `formControl` or `formControlName`) prints `[maxlength]`, not `[attr.maxlength]`, since Angular's `MaxLengthValidator` is `[maxlength][ngModel]` and a selector matches a property binding only: the validation was switched off with no error. vue: `each users as u (u.name) { … } else { … }` keeps the item type, so `vue-tsc` no longer says `'u' is of type 'unknown'` (the collection is made an array with `[].concat(Array.from(…))`, with no cast). core: `braceml lint` and the Vite plugin's `warn` say that `Dialog onsave={f}` (vue) and `app-dialog onsave={f}` (angular) are a prop and an input, not the event `save`, with the way to write the event; `DOM_EVENTS` is the one list of DOM event names that both targets read, so Vue now also treats `compositionstart` and `visibilitychange` as events and Angular `command`.
