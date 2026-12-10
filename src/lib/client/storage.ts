"use client";

const playerKey = (code: string) => `snowball:player:${code.toUpperCase()}`;
const hostKey = (code: string) => `snowball:host:${code.toUpperCase()}`;

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string | null) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* private mode */
  }
}

export const storage = {
  playerToken: (code: string) => read(playerKey(code)),
  setPlayerToken: (code: string, token: string | null) => write(playerKey(code), token),
  hostToken: (code: string) => read(hostKey(code)),
  setHostToken: (code: string, token: string | null) => write(hostKey(code), token),
  hostPin: (code: string) => read(`${hostKey(code)}:pin`),
  setHostPin: (code: string, pin: string) => write(`${hostKey(code)}:pin`, pin),
  lastName: () => read("snowball:name"),
  setLastName: (name: string) => write("snowball:name", name),
};
