import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
const env = new URL("../server/.env", import.meta.url);
if (!existsSync(env)) {
  const template = readFileSync(
    new URL("../server/.env.example", import.meta.url),
    "utf8",
  );
  writeFileSync(
    env,
    template.replace(
      "replace_with_a_long_random_secret",
      randomBytes(48).toString("hex"),
    ),
    { flag: "wx" },
  );
  console.log(
    "Created server/.env with local MongoDB defaults and a fresh signing secret.",
  );
}
