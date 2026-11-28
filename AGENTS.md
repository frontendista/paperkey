# Repository instructions

## UI/UX work

Apply Emil Kowalski's interaction design rules when you build, change, or
review a user interface.

### Decide when to use motion

- Give each animation a purpose. Use it to confirm an action, show where an
  element came from, or explain a change of state. Remove decorative motion.
- Keep keyboard actions instant. Skip animation for actions a user can trigger
  100 or more times a day. For example, a command palette can open and close
  immediately.

### Set timing and easing

- Use a strong ease-out curve for entry and exit. Start with
  `cubic-bezier(0.23, 1, 0.32, 1)`. Avoid ease-in for UI feedback. Reserve
  ease-in-out for elements already on screen that move or change shape.
- Keep standard transitions under 300 ms. Use 100–160 ms for button feedback,
  125–200 ms for tooltip transitions, and 150–250 ms for dropdowns.
- Delay the first tooltip on hover to prevent accidental display. Once it
  opens, show adjacent tooltips with 0 ms delay.
- If a spinner makes a wait feel slow, try a faster rotation and compare the
  two at the same load time.

### Make motion follow the interaction

- Start scale transitions near the final size, such as `scale(0.95)`. Scale
  popovers from their trigger with `transform-origin`. Scale modals from
  their center.
- Use `scale(0.97)` on a button's pointer press for immediate feedback.
  Keep keyboard activation instant.
- If two states look doubled during a crossfade, try a brief 2 px blur.
- Use CSS transitions or springs for gestures that can reverse mid-motion.
  Continue from the current position. Use a spring to preserve velocity when
  the user reverses a drag or presses Escape.
- Let a drawer close on a fast flick or a long drag. A short, fast flick can
  qualify on velocity alone (for example, above 0.11 px/ms). Add resistance
  when the user drags past a boundary.
- Capture the active pointer during a drag. Ignore additional touch points so
  a second finger cannot move the element.

### Keep feedback smooth and accessible

- Prefer CSS transitions on `transform` and `opacity` so the browser can
  animate them on the compositor. Avoid layout and paint on each frame.
- During a drag, update the dragged element directly. Changing an inherited
  CSS variable on a parent can force style updates throughout its subtree.
- Put hover effects inside `@media (hover: hover) and (pointer: fine)` so
  touch input cannot leave a control in its hover state.
- Honor `prefers-reduced-motion`. Remove movement and scaling. Keep a short
  fade when it helps the user see a state change.
- Pause toast dismissal timers while the tab is hidden. Keep the gaps between
  stacked toasts inside the hover area so crossing a gap keeps the timer paused.

### Choose and review defaults

- Choose timing, easing, and styles that work with the default configuration.
  Keep setup simple. For example, when using Sonner, mount one `<Toaster />`
  and call `toast()` where feedback is needed.
- Inspect motion at 2–5× slower playback in DevTools. Check it at normal
  speed under load. When possible, review it again the next day.
- Study interfaces you use daily. Identify the detail that makes an
  interaction work, such as the press response or the point where a drag
  settles. Use that observation when reviewing similar interactions here.

## Testing

This application runs entirely on the client. Use end-to-end (E2E) tests to
verify all application behavior. This repository does not require unit or
integration tests.

## Commits

Use Conventional Commits for every commit message. Start the subject with a
type and a short description, for example `docs: update testing policy`.
