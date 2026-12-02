export interface Meta {
  dataId: number;
  code: string;
  type: number;
  level: number;
  znoCode: string;
  state: number;
  effectTm: string;
  isChange: number;
}
export type Position = [number, number];
export type Bounds = { minX: number; minY: number; maxX: number; maxY: number };
export type Item = Meta & Bounds;
export interface Shape {
  item: Item;
  rings?: Position[][][];
  label?: Position;
}
export type Query =
  | {
      kind: "view";
      bounds: Bounds;
      zone: string;
      selected: number | null;
      labels: boolean;
      known: number[];
    }
  | { kind: "code"; query: string; exact: boolean }
  | { kind: "point"; lat: number; lng: number }
  | { kind: "fit"; zone: string };
export type Reply =
  | { kind: "view"; ids: number[]; shapes: Shape[]; total: number }
  | { kind: "code"; items: Item[]; exact: boolean }
  | { kind: "point"; items: Item[]; lat: number; lng: number }
  | { kind: "fit"; bounds: Bounds | null };
export type Command =
  | { kind: "load"; generation: number; force: boolean }
  | (Query & { generation: number; requestId: number });
export type Message =
  | ((
      | { kind: "progress"; bytes: number }
      | { kind: "ready"; count: number; zones: string[]; elapsed: number; version: string | null; source: "api" | "cache" | "uncached" }
      | { kind: "error"; message: string }
    ) & { generation: number })
  | (Reply & { generation: number; requestId: number; elapsed: number });
