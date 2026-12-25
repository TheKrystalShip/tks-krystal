// The mark the assistant's service puts in the place of a value it hides: `[secret STRIPE_KEY]`.
const MARK = /(\[secret [A-Za-z_][A-Za-z0-9_.-]*\])/;

// SecretText — text a tool read or a command it ran, with each hidden value's mark set apart from the words around it.
/**
 * @param {object} props
 * @param {string} props.text
 */
function SecretText({ text }) {
  const parts = text.split(MARK);
  // Every second part is what the pattern caught.
  return parts.length === 1 ? text : <>{parts.map((part, i) => (i % 2 ? <span key={i} className="k-chat-secret">{part}</span> : part))}</>;
}

export { SecretText };
