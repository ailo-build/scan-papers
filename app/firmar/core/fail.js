/** An error with a code. The screen looks up error.CODE in texts.json. */
export class Fail extends Error {
  constructor(code, data) { super(code); this.code = code; this.data = data; }
}
