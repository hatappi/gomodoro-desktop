// Starts the built app and checks that the window renders.
// Usage: electron scripts/smoke-test.cjs (run "npm run package" first)
const { app } = require("electron");

const TIMEOUT_MS = 30_000;

const finish = (error) => {
  console.log(error ? `Smoke test failed: ${error}` : "Smoke test passed");
  app.exit(error ? 1 : 0);
};

setTimeout(() => finish("the window did not render in time"), TIMEOUT_MS);

app.on("web-contents-created", (_event, contents) => {
  contents.on("preload-error", (_e, path, error) =>
    finish(`${path}: ${error.message}`),
  );
  contents.on("did-fail-load", (_e, _code, description) => finish(description));
  contents.on("did-finish-load", async () => {
    // React renders asynchronously, so check until something is on the screen.
    const rendered = await contents.executeJavaScript(`
      new Promise((resolve) => {
        const check = () =>
          document.getElementById("root").innerText.trim()
            ? resolve(true)
            : setTimeout(check, 100);
        check();
      })
    `);
    if (rendered) finish();
  });
});

require("../.vite/build/main.js");
