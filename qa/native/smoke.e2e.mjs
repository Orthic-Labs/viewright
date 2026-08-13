describe("ViewRight native shell", () => {
  it("renders the application root through the embedded Tauri WebDriver", async () => {
    const root = await $("#root");
    await root.waitForExist({ timeout: 30_000 });
    if (!(await root.getText()).trim())
      throw new Error("ViewRight rendered an empty application root");
  });
});
