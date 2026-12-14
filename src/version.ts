import manifest from '../package.json' with { type: 'json' };

/** Software identity is independent of the caller's registration and the bound project. */
export const SERVER_INFO = Object.freeze({ name: 'lore', version: manifest.version });
