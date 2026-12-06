// Creates a local .env from .env.example on first install so `npm run dev` works out of the box.
import { existsSync, copyFileSync } from "node:fs";
if (!existsSync(".env") && existsSync(".env.example")) {
  copyFileSync(".env.example", ".env");
  console.log("[grocerygetter] created .env from .env.example");
}
