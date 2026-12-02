import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Maximize,
  RotateCcw,
  Database,
  X,
  MapPin,
  RefreshCw,
  SlidersHorizontal,
} from "lucide-react";
import { Atlas, defaults, initial, layers } from "./components/atlas";
import { searchAddress, type Hit, type Provider } from "./services/address";
import "./style.css";

function Button({
  name,
  children,
  action,
  disabled = false,
}: {
  name: string;
  children: React.ReactNode;
  action: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="tool"
      title={name}
      aria-label={name}
      onClick={action}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
function App() {
  const host = useRef<HTMLDivElement>(null),
    atlas = useRef<Atlas | null>(null),
    addressJob = useRef<AbortController | null>(null);
  const [state, setState] = useState(initial),
    [open, setOpen] = useState(() => innerWidth > 700),
    [tab, setTab] = useState("Kode"),
    [code, setCode] = useState(""),
    [coord, setCoord] = useState(""),
    [address, setAddress] = useState(""),
    [provider, setProvider] = useState<Provider>("Nominatim"),
    [hits, setHits] = useState<Hit[]>([]),
    [busy, setBusy] = useState(false),
    [style, setStyle] = useState(defaults),
    [base, setBase] = useState<string>(layers[0]);
  useEffect(() => {
    const viewer = new Atlas(host.current!, setState);
    atlas.current = viewer;
    const timer = setTimeout(() => viewer.load(), 0);
    return () => {
      clearTimeout(timer);
      addressJob.current?.abort();
      viewer.dispose();
      atlas.current = null;
    };
  }, []);
  const reset = () => {
    addressJob.current?.abort();
    setCode("");
    setCoord("");
    setAddress("");
    setHits([]);
    atlas.current?.clear();
    atlas.current?.focusJakarta();
  };
  const change = (next: typeof defaults) => {
    setStyle(next);
    atlas.current?.settings(next);
  };
  const lookup = async () => {
    if (busy || !address.trim()) return;
    const job = new AbortController();
    addressJob.current?.abort();
    addressJob.current = job;
    setHits([]);
    setBusy(true);
    try {
      const results = await searchAddress(address.trim(), provider, job.signal);
      if (job.signal.aborted) return;
      setHits(results);
      atlas.current?.patch({
        status: results.length
          ? "Pilih kandidat alamat"
          : "Alamat tidak ditemukan",
      });
    } catch (error) {
      if (!job.signal.aborted)
        atlas.current?.patch({
          status: error instanceof Error ? error.message : "Geocoding gagal",
        });
    } finally {
      if (addressJob.current === job) setBusy(false);
    }
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (tab === "Alamat") {
      void lookup();
      return;
    }
    if (tab === "Kode") {
      atlas.current?.ask({ kind: "code", query: code, exact: true });
      return;
    }
    const parts = coord.trim().split(/[,\s]+/);
    if (parts.length !== 2 || parts.some((part) => !part)) {
      atlas.current?.patch({
        status: "Masukkan latitude, longitude yang valid",
      });
      return;
    }
    atlas.current?.point(Number(parts[0]), Number(parts[1]));
  };
  return (
    <main className={open ? "shell open" : "shell"}>
      <header>
        <span className="brandmark">
          <Layers />
        </span>
        <h1>Polygon Viewer</h1>
        <span className="divider" />
        <span className="context">Atlas wilayah Indonesia</span>
        <span className="local">Lokal</span>
      </header>
      <div className="workspace">
        <aside aria-label="Panel peta" hidden={!open}>
          <section>
            <div className="heading">
              <h2>Pencarian</h2>
              <Button name="Bersihkan pencarian" action={reset}>
                <X />
              </Button>
            </div>
            <div className="tabs" role="tablist">
              {["Kode", "Koordinat", "Alamat"].map((name) => (
                <button
                  key={name}
                  role="tab"
                  aria-selected={tab === name}
                  onClick={() => setTab(name)}
                >
                  {name === "Kode" ? "Unit Zone" : name}
                </button>
              ))}
            </div>
            <form onSubmit={submit}>
              <label htmlFor="search">
                {tab === "Kode"
                  ? "Unit Zone"
                  : tab === "Alamat"
                    ? "Alamat atau tempat"
                    : "Latitude, longitude"}
              </label>
              <div className="inputrow">
                <input
                  id="search"
                  value={
                    tab === "Kode" ? code : tab === "Alamat" ? address : coord
                  }
                  placeholder={
                    tab === "Kode"
                      ? "HLM-GMB00"
                      : tab === "Alamat"
                        ? "Jalan, kota, kode pos"
                        : "-6.168, 106.864"
                  }
                  list={tab === "Kode" ? "codes" : undefined}
                  autoComplete="off"
                  onChange={(event) => {
                    const value = event.target.value;
                    if (tab === "Kode") {
                      setCode(value);
                      atlas.current?.ask({
                        kind: "code",
                        query: value,
                        exact: false,
                      });
                    } else if (tab === "Alamat") setAddress(value);
                    else setCoord(value);
                  }}
                />
                <button
                  aria-label="Cari"
                  title="Cari"
                  disabled={busy && tab === "Alamat"}
                >
                  <Search size={17} />
                </button>
              </div>
              <datalist id="codes">
                {state.suggestions.map((item) => (
                  <option key={item.dataId}>{item.code}</option>
                ))}
              </datalist>
            </form>
            {tab === "Alamat" && (
              <>
                <label>
                  Provider
                  <select
                    value={provider}
                    onChange={(event) =>
                      setProvider(event.target.value as Provider)
                    }
                  >
                    <option>Nominatim</option>
                    <option>Photon</option>
                  </select>
                </label>
                <p className="notice">
                  Menekan Cari mengirim alamat ke {provider}. Jangan masukkan
                  alamat rahasia.
                </p>
                {hits.length > 0 && (
                  <label>
                    Kandidat (skor kecocokan, bukan probabilitas)
                    <select
                      defaultValue=""
                      onChange={(event) => {
                        const hit = hits[Number(event.target.value)];
                        setCoord(`${hit.lat}, ${hit.lng}`);
                        atlas.current?.point(hit.lat, hit.lng);
                      }}
                    >
                      <option value="" disabled>
                        Pilih alamat
                      </option>
                      {hits.map((hit, index) => (
                        <option key={index} value={index}>
                          {hit.score}% · {hit.name} · {hit.precision}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </>
            )}
            {tab !== "Kode" && (
              <button
                className="flat"
                onClick={() => {
                  const viewer = atlas.current;
                  if (viewer) {
                    viewer.picking = !viewer.picking;
                    viewer.patch({
                      status: viewer.picking
                        ? "Klik lokasi pada peta"
                        : "Pemilihan dibatalkan",
                    });
                  }
                }}
              >
                <MapPin size={15} /> Pilih titik di peta
              </button>
            )}
            {state.point && tab !== "Kode" && <output>{state.point}</output>}
            {state.matches.length > 0 && (
              <label>
                Unit Zone yang cocok
                <select
                  value={
                    state.selectedId ?? ""
                  }
                  onChange={(event) => {
                    const hit = state.matches.find(
                      (item) => item.dataId === Number(event.target.value),
                    );
                    if (hit) atlas.current?.focus(hit);
                  }}
                >
                  <option value="" disabled>
                    Pilih polygon
                  </option>
                  {state.matches.map((item) => (
                    <option key={item.dataId} value={item.dataId}>
                      {item.code} · {item.dataId}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </section>
          <section>
            <div className="heading">
              <h2>Wilayah</h2>
              <Button
                name="Tampilkan seluruh wilayah"
                action={() =>
                  atlas.current?.ask({ kind: "fit", zone: state.zone })
                }
              >
                <Maximize />
              </Button>
            </div>
            <label>
              Zona
              <select
                value={state.zone}
                aria-label="Zona"
                onChange={(event) => atlas.current?.zone(event.target.value)}
              >
                <option value="">Semua zona</option>
                {state.zones.map((zone) => (
                  <option key={zone}>{zone}</option>
                ))}
              </select>
            </label>
          </section>
          <details open>
            <summary>
              <Layers size={15} /> Peta dasar
            </summary>
            <fieldset aria-label="Peta dasar">
              {layers.map((name) => (
                <label className="choice" key={name}>
                  <input
                    type="radio"
                    name="base"
                    checked={base === name}
                    onChange={() => {
                      setBase(name);
                      atlas.current?.basemap(name);
                    }}
                  />
                  {name}
                </label>
              ))}
            </fieldset>
          </details>
          <details>
            <summary>
              <SlidersHorizontal size={15} /> Pengaturan polygon
            </summary>
            <div className="body">
              {(
                [
                  ["weight", "Ketebalan garis", 1, 20, "px"],
                  ["opacity", "Opasitas garis", 0, 100, "%"],
                  ["fillOpacity", "Opasitas isi", 0, 100, "%"],
                  ["font", "Ukuran label", 10, 36, "px"],
                ] as const
              ).map(([key, title, min, max, suffix]) => (
                <label key={key} className="range" htmlFor={`setting-${key}`}>
                  {title}
                  <output>
                    {style[key]} {suffix}
                  </output>
                  <input
                    type="range"
                    id={`setting-${key}`}
                    min={min}
                    max={max}
                    value={style[key]}
                    onChange={(event) =>
                      change({ ...style, [key]: Number(event.target.value) })
                    }
                  />
                </label>
              ))}
              {(["fill", "labels"] as const).map((key) => (
                <label key={key} className="choice">
                  <input
                    type="checkbox"
                    checked={style[key]}
                    onChange={(event) =>
                      change({ ...style, [key]: event.target.checked })
                    }
                  />
                  {key === "fill" ? "Isi polygon" : "Label kode"}
                </label>
              ))}
              <button className="flat" onClick={() => change(defaults)}>
                <RotateCcw size={14} /> Reset pengaturan
              </button>
            </div>
          </details>
          <details open>
            <summary>
              <Database size={15} /> Data API
            </summary>
            <div className="body">
              <div className="tools">
                <Button
                  name="Muat ulang API"
                  action={() => atlas.current?.load(true)}
                >
                  <RefreshCw />
                </Button>
                {state.loading && (
                  <Button
                    name="Batalkan pemuatan"
                    action={() => atlas.current?.cancel()}
                  >
                    <X />
                  </Button>
                )}
              </div>
            </div>
          </details>
        </aside>
        <div className="canvas">
          <div ref={host} id="map" aria-label="Peta polygon" aria-busy={state.loading} />
          {state.loading && (
            <div className={state.preview ? "map-loading with-preview" : "map-loading"} aria-hidden="true">
              <div className="map-loading-label">
                <span className="map-spinner" />
                <strong>{state.preview ? "Pratinjau tersimpan · menyiapkan peta interaktif…" : "Memuat data polygon…"}</strong>
                {state.bytes > 0 && <small>{(state.bytes / 1048576).toFixed(1)} MiB diterima</small>}
              </div>
            </div>
          )}
          <div className="panel-toggle">
            <Button
              name={open ? "Sembunyikan panel" : "Tampilkan panel"}
              action={() => setOpen(!open)}
            >
              {open ? <PanelLeftClose /> : <PanelLeftOpen />}
            </Button>
          </div>
          {state.tileError && (
            <span className="tile-warning">{state.tileError}</span>
          )}
        </div>
      </div>
      <footer>
        <span role="status">
          {state.status}
          {state.loading && ` · ${(state.bytes / 1048576).toFixed(1)} MiB`}
        </span>
        <span data-testid="metrics">
          {state.count} polygon · {state.visible} terlihat
          {state.omitted > 0 && ` · ${state.omitted} tidak dirender`} · render{" "}
          {state.renderMs.toFixed(1)} ms · indeks {Math.round(state.loadMs)} ms
          · cari {state.searchMs.toFixed(2)} ms
        </span>
      </footer>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
