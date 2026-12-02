import { expect, test } from "vitest";
import { Spatial } from "./spatial";
const meta = {
  code: "Ab",
  dataId: 1,
  type: 3,
  level: 7,
  state: 0,
  znoCode: "ZZ",
  effectTm: "2024-08-12",
  isChange: 1,
};
test("original rings cover boundaries but exclude holes; all duplicate matches survive", () => {
  const index = new Spatial();
  const wkt =
    "MULTIPOLYGON(((0 0,5 0,5 5,0 5,0 0),(1 1,2 1,2 2,1 2,1 1)),((8 0,9 0,9 1,8 0)))";
  for (const dataId of [1, 2]) index.add({ ...meta, dataId, wkt }, "3_7");
  index.finish();
  for (const [lng, lat, count] of [
    [0, 0, 2],
    [1, 1, 2],
    [1.5, 1.5, 0],
    [8.8, 0.2, 2],
    [10, 10, 0],
  ])
    expect(index.query({ kind: "point", lat, lng })).toMatchObject({
      items: Array.from({ length: count }, () => expect.anything()),
    });
  expect(index.query({ kind: "code", exact: true, query: "aB" })).toMatchObject(
    { items: [meta, { ...meta, dataId: 2 }] },
  );
  const view = index.query({
    kind: "view",
    bounds: { minX: 0, maxX: 9, minY: 0, maxY: 5 },
    labels: true,
    known: [],
    selected: null,
    zone: "",
  });
  if (view.kind !== "view") throw Error();
  const [lng, lat] = view.shapes[0].label!;
  expect(index.query({ kind: "point", lat, lng })).toMatchObject({
    items: [expect.anything(), expect.anything()],
  });
});
test("cap includes selection and reports omitted count", () => {
  const index = new Spatial();
  for (let dataId = 1; dataId <= 2502; dataId++)
    index.add({ ...meta, dataId, wkt: "POLYGON((0 0,1 0,1 1,0 0))" }, "3_7");
  index.finish();
  const view = index.query({
    kind: "view",
    bounds: { minX: 0, maxX: 1, minY: 0, maxY: 1 },
    selected: 2502,
    labels: false,
    known: [],
    zone: "",
  });
  if (view.kind !== "view") throw Error();
  expect(view.ids).toHaveLength(2500);
  expect(view.ids).toContain(2502);
  expect(view.total).toBe(2502);
});
