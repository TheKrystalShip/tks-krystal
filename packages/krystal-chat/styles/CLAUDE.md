# packages/krystal-chat/styles

The rules in `packages/krystal/styles/CLAUDE.md` hold here too.

- **A class has its rules in one sheet, phone rules included.** The sheets share one layer, so of two rules for the same class the
  one in the later sheet wins, even over an earlier sheet's `@media` rule, and the loser goes unnoticed. Look for the class in
  every sheet before you add a rule. The composer's box and its field are in `chat.css`, its bar and the slash menu in
  `chat-composer.css`.
- **The composer's text is two layers that must match exactly:** the real `textarea`, whose text is transparent, and
  `.k-chat-composer__hl` painted behind it. The caret stands where the textarea says. A rule that changes the font, size, padding,
  wrapping or height of one names both. In the layer, change only colour and background. A different
  weight or font for code moves the caret away from the text, which is why code there is not monospaced.
- **Ask about the chat's own width, not the window's.** A chat in a dock is as narrow as a phone on a wide screen. Use the containers
  `chatturn` and `chat-composer`, and keep `@media (max-width: 768px)` for what depends on the screen being a phone.
- **`--chat-ground` is what the conversation is drawn on.** The bubble's shadow is cut from it. A rule that gives the main panel
  another background sets this property, or the shadow shows as a patch of the old colour.
- **The chat's own menus stand over everything, toasts and dialogs included.** They are not part of the order that core's sheets keep.
