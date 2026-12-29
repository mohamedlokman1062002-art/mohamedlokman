const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require("@firebase/rules-unit-testing");
const { test, before, after, beforeEach } = require("node:test");
const fs = require("node:fs");

let testEnv;
const PROJECT_ID = process.env.GCP_PROJECT || "demo-no-project";
const ALICE_UID = "alice_123";
const BOB_UID = "bob_456";

const [emulatorHost, emulatorPortStr] = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8085").split(":");
const emulatorPort = parseInt(emulatorPortStr, 10);

before(async () => {
  const rules = fs.readFileSync("./firestore.rules", "utf8");
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: emulatorHost,
      port: emulatorPort,
    },
  });
});

after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

beforeEach(async () => {
  if (testEnv) {
    await testEnv.clearFirestore();
  }
});

test("Unauthenticated user: cannot read products", async () => {
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  await assertFails(unauthDb.collection("products").get());
});

test("Authenticated user: can read and create products", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  await assertSucceeds(
    aliceDb.collection("products").doc("prod_1").set({
      name: "IMB-142",
      order: 1,
      steps: ["SMT", "Through-Hole"],
    })
  );
  await assertSucceeds(aliceDb.collection("products").get());
});

test("Authenticated user: can create board record with matching userId", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  await assertSucceeds(
    aliceDb.collection("board_records").doc("rec_1").set({
      productId: "prod_1",
      productName: "IMB-142",
      boardSerial: "SN-00123",
      technicianName: "أحمد محمود",
      userId: ALICE_UID,
      isCompleted: false,
    })
  );
});

test("Authenticated user: cannot create board record with mismatched userId", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  await assertFails(
    aliceDb.collection("board_records").doc("rec_2").set({
      productId: "prod_1",
      productName: "IMB-142",
      boardSerial: "SN-00124",
      technicianName: "كريم حسن",
      userId: BOB_UID, // Mismatched UID
      isCompleted: false,
    })
  );
});

test("Authenticated user: can create and read shipped products", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  await assertSucceeds(
    aliceDb.collection("shipped_products").doc("ship_1").set({
      productName: "ODC-341",
      quantity: 50,
      projectName: "مشروع القاهرة الذكية",
      technicianName: "أحمد محمود",
      userId: ALICE_UID,
    })
  );
  await assertSucceeds(aliceDb.collection("shipped_products").get());
});
