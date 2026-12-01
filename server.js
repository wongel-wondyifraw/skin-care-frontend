/* eslint-disable @typescript-eslint/no-require-imports */
// cPanel "Setup Node.js App" (Phusion Passenger) startup file.
// Run `npm run build` first; this serves the production build.
const { createServer } = require("node:http");
const next = require("next");

const port = Number(process.env.PORT) || 3000;
const app = next({ dev: false, dir: __dirname });
const handle = app.getRequestHandler();

app
  .prepare()
  .then(() => {
    createServer((req, res) => handle(req, res)).listen(port, () => {
      console.log(`Medaf frontend ready on port ${port}`);
    });
  })
  .catch((err) => {
    console.error("Failed to start Next.js", err);
    process.exit(1);
  });
