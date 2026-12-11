import { Component, inject, ViewChild, ElementRef } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { HttpClient } from "@angular/common/http";
import { firstValueFrom } from "rxjs";
import { Producto } from "./productos.service";
import {
  LucideAngularModule,
  LayoutDashboard,
  Package,
  Tags,
  ArrowDownLeft,
  ArrowUpRight,
  Truck,
  CalendarClock,
  ChartNoAxesCombined,
  Settings,
  LogOut,
  Menu,
  Sun,
  Moon,
  Search,
  Plus,
  Bell,
  PenLine,
  ArrowLeftRight,
  Archive,
  X,
  Download,
  Printer,
  ChevronRight,
  ChevronLeft,
  Boxes,
  TriangleAlert,
  Wallet,
  Users,
  History,
  ScanBarcode,
} from "lucide-angular";
type Product = Producto & { proveedor?: string; foto?: string };
type Account = { nombre: string; rol: string; activo?: number };
type Movement = {
  idProducto: string;
  cantidad: number;
  fecha: string;
  usuario?: string;
};
type Entity = { nombre: string; contacto?: string };
type Panel = {
  productos: Product[];
  movimientos: Movement[];
  categorias: Entity[];
  proveedores: Entity[];
  usuarios: Account[];
  auditoria: {
    accion: string;
    detalle: string;
    fecha: string;
    usuario: string;
  }[];
};
@Component({
  selector: "app-root",
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule],
  templateUrl: "./app.html",
})
export class App {
  http = inject(HttpClient);
  i = {
    Menu,
    Sun,
    Moon,
    Search,
    Plus,
    Bell,
    PenLine,
    ArrowLeftRight,
    Archive,
    X,
    Download,
    Printer,
    ChevronRight,
    ChevronLeft,
    Boxes,
    TriangleAlert,
    Wallet,
    Users,
    History,
    ScanBarcode,
    LogOut,
    Package,
    CalendarClock,
    ArrowDownLeft,
    ArrowUpRight,
  };
  nav = [
    "Inicio",
    "Inventario",
    "Categorías",
    "Entradas",
    "Salidas",
    "Proveedores",
    "Vencimientos",
    "Reportes",
    "Configuración",
  ];
  icons = [
    LayoutDashboard,
    Package,
    Tags,
    ArrowDownLeft,
    ArrowUpRight,
    Truck,
    CalendarClock,
    ChartNoAxesCombined,
    Settings,
  ];
  view = 0;
  collapsed = false;
  mobile = false;
  dark = localStorage.getItem("tema") === "oscuro";
  user?: Account;
  initial = false;
  ready = false;
  busy = false;
  error = "";
  notice = "";
  timer?: ReturnType<typeof setTimeout>;
  data?: Panel;
  products: Product[] = [];
  q = "";
  cat = "";
  status = "";
  page = 0;
  size = 10;
  sortKey: keyof Product = "nombre";
  dir = 1;
  name = "";
  password = "";
  modal = "";
  draft: any = {};
  selected?: Product;
  sign = 1;
  @ViewChild("dialog") dialog!: ElementRef<HTMLDialogElement>;
  get admin() {
    return this.user?.rol === "Administrador";
  }
  constructor() {
    this.init();
  }
  async api<T = any>(route: string, method = "GET", body?: unknown) {
    return firstValueFrom(
      this.http.request<T>(method, "/api/" + route, {
        headers: { "X-Farmastock": "1" },
        body,
      }),
    );
  }
  async run(fn: () => Promise<void>) {
    if (this.busy) return;
    this.busy = true;
    this.error = "";
    try {
      await fn();
    } catch (e: any) {
      if (e.status === 401 && this.user) this.reset();
      this.error =
        e.error?.error ||
        "No se pudo conectar. Comprueba que la API esté en ejecución.";
    } finally {
      this.busy = false;
    }
  }
  init() {
    this.run(async () => {
      const r = await this.api("sesion");
      this.initial = r.inicial;
      this.ready = true;
      this.user = r.user;
      if (this.user) await this.refresh();
    });
  }
  login() {
    this.run(async () => {
      const r = await this.api("sesion", "POST", {
        inicial: this.initial,
        nombre: this.name,
        clave: this.password,
      });
      this.password = "";
      this.user = r.user;
      this.initial = false;
      await this.refresh();
    });
  }
  logout() {
    this.run(async () => {
      await this.api("sesion", "DELETE");
      this.reset();
    });
  }
  reset() {
    this.close();
    this.user = undefined;
    this.data = undefined;
    this.products = [];
    this.name = "";
    this.password = "";
    this.notice = "";
    this.go(0);
  }
  async refresh() {
    this.data = await this.api<Panel>("panel");
    this.products = this.data.productos.filter((p) => p.activo);
    this.page = 0;
  }
  go(n: number) {
    this.view = n;
    this.mobile = false;
    this.q = this.cat = this.status = "";
    this.page = 0;
    this.error = "";
    window.scrollTo(0, 0);
  }
  toggle() {
    if (matchMedia("(max-width: 850px)").matches) this.mobile = !this.mobile;
    else this.collapsed = !this.collapsed;
  }
  theme() {
    this.dark = !this.dark;
    localStorage.setItem("tema", this.dark ? "oscuro" : "claro");
  }
  toast(s: string) {
    this.notice = s;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => (this.notice = ""), 5500);
  }
  days(p: Product) {
    const now = new Date();
    return p.esPerecedero && p.fechaVencimiento
      ? (Date.parse(p.fechaVencimiento) -
          Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) /
          86400000
      : Infinity;
  }
  stock(p: Product) {
    return !p.stockActual
      ? "Agotado"
      : p.stockActual <= p.stockMinimo
        ? "Stock bajo"
        : "Disponible";
  }
  get alerts() {
    return this.products.filter((p) => p.stockActual <= p.stockMinimo);
  }
  get expires() {
    return this.products
      .filter((p) => this.days(p) <= 30)
      .sort((a, b) => this.days(a) - this.days(b));
  }
  get value() {
    return this.products.reduce((s, p) => s + p.stockActual * p.costoCompra, 0);
  }
  get units() {
    return this.products.reduce((s, p) => s + p.stockActual, 0);
  }
  filter(n: number, status = "", cat = "") {
    this.go(n);
    this.status = status;
    this.cat = cat;
  }
  order(k: keyof Product) {
    this.dir = this.sortKey === k ? -this.dir : 1;
    this.sortKey = k;
    this.page = 0;
  }
  get rows() {
    const s = this.q.trim().toLowerCase();
    return this.products
      .filter(
        (p) =>
          [p.nombre, p.sku, p.codigoBarras, p.lote]
            .join(" ")
            .toLowerCase()
            .includes(s) &&
          (!this.cat || p.categoria === this.cat) &&
          (!this.status ||
            (this.status === "Crítico"
              ? p.stockActual <= p.stockMinimo
              : this.stock(p) === this.status)),
      )
      .sort(
        (a, b) =>
          this.dir *
          String(a[this.sortKey]).localeCompare(String(b[this.sortKey]), "es", {
            numeric: true,
          }),
      );
  }
  get history() {
    return [...this.data!.movimientos]
      .reverse()
      .filter((m) =>
        this.view === 3
          ? m.cantidad > 0
          : this.view === 4
            ? m.cantidad < 0
            : true,
      );
  }
  product(id: string) {
    return this.data!.productos.find((p) => p.id === id)?.nombre || id;
  }
  count(c: string) {
    return this.products.filter((p) => p.categoria === c).length;
  }
  get months() {
    const now = new Date();
    const list = Array.from({ length: 6 }, (_, j) => {
      const d = new Date(now.getFullYear(), now.getMonth() - 5 + j, 1);
      let entrada = 0,
        salida = 0;
      for (const m of this.data!.movimientos) {
        const t = new Date(m.fecha);
        if (
          t.getMonth() === d.getMonth() &&
          t.getFullYear() === d.getFullYear()
        ) {
          if (m.cantidad > 0) entrada += m.cantidad;
          else salida -= m.cantidad;
        }
      }
      return {
        mes: d.toLocaleString("es", { month: "short" }),
        entrada,
        salida,
      };
    });
    const max = Math.max(1, ...list.flatMap((m) => [m.entrada, m.salida]));
    return list.map((m) => ({ ...m, max }));
  }
  get rotation() {
    return this.data!.productos.map((p) => ({
      nombre: p.nombre,
      total: this.data!.movimientos.filter(
        (m) => m.idProducto === p.id && m.cantidad < 0,
      ).reduce((s, m) => s - m.cantidad, 0),
    }))
      .filter((p) => p.total)
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);
  }
  open(title: string, p?: Product, sign = 1) {
    this.error = "";
    this.selected = p;
    this.sign = sign;
    this.modal = title;
    this.draft =
      title === "Movimiento"
        ? { id: p?.id || "", cantidad: 1 }
        : p
          ? { ...p }
          : {
              rol: "Empleado",
              categoria: this.data!.categorias[0]?.nombre,
              proveedor: "",
              stockMinimo: 1,
              esPerecedero: false,
              fechaVencimiento: "",
            };
    this.original = JSON.stringify(this.draft);
    this.discard = false;
    this.dialog.nativeElement.showModal();
  }
  get chosen() {
    return this.products.find((p) => p.id === this.draft.id);
  }
  original = "";
  discard = false;
  cancel() {
    if (this.busy) return;
    if (JSON.stringify(this.draft) !== this.original) this.discard = true;
    else this.close();
  }
  get duplicate() {
    return (
      !this.selected &&
      this.data?.productos.some((p) => p.sku === this.draft.sku)
    );
  }
  async photo(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.error = "";
    if (
      !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
      file.size > 64000
    ) {
      input.value = "";
      this.error = "Elige un PNG, JPEG o WebP de hasta 64 KB.";
      return;
    }
    const draft = this.draft;
    const reader = new FileReader();
    reader.onload = () => (draft.foto = reader.result);
    reader.readAsDataURL(file);
  }
  close() {
    this.dialog?.nativeElement.close();
    this.modal = "";
    this.error = "";
    this.draft = {};
    this.selected = undefined;
  }
  save() {
    if (this.discard || (this.duplicate && this.modal === "Nuevo producto"))
      return;
    this.run(async () => {
      const d = this.draft,
        p = this.selected;
      switch (this.modal) {
        case "Movimiento":
          await this.api("movimientos", "POST", {
            id: d.id,
            cantidad: this.sign * d.cantidad,
          });
          break;
        case "Dar de baja":
          await this.api("productos/" + p!.id, "DELETE");
          break;
        case "Nuevo usuario":
          await this.api("usuarios", "POST", d);
          break;
        case "Nueva categoría":
          await this.api("categorias", "POST", d);
          break;
        case "Nuevo proveedor":
          await this.api("proveedores", "POST", d);
          break;
        default:
          if (!d.esPerecedero) d.fechaVencimiento = "";
          await this.api(
            p ? "productos/" + p.id : "productos",
            p ? "PATCH" : "POST",
            d,
          );
      }
      this.close();
      this.toast("Cambios guardados");
      await this.refresh();
    });
  }
  switchUser(u: Account) {
    this.run(async () => {
      await this.api("usuarios", "PATCH", { nombre: u.nombre });
      await this.refresh();
    });
  }
  backup() {
    this.run(async () => {
      const r = await this.api("respaldo", "POST", {});
      this.toast("Copia guardada en data/" + r.archivo);
      await this.refresh();
    });
  }
  print() {
    window.print();
  }
  excel() {
    this.run(async () => {
      const write = (await import("write-excel-file")).default;
      const rows = [
        [
          "Producto",
          "SKU",
          "Categoría",
          "Código",
          "Lote",
          "Stock",
          "Mínimo",
          "Costo S/",
          "Precio S/",
          "Vencimiento",
          "Proveedor",
        ],
        ...this.rows.map((p) => [
          p.nombre,
          p.sku,
          p.categoria,
          p.codigoBarras,
          p.lote,
          p.stockActual,
          p.stockMinimo,
          p.costoCompra,
          p.precioVenta,
          p.esPerecedero ? p.fechaVencimiento : "",
          p.proveedor || "",
        ]),
      ];
      await write(
        rows.map((row) => row.map((value) => ({ value }))),
        {
          fileName: "Inventario.xlsx",
          columns: rows[0].map(() => ({ width: 22 })),
        },
      );
    });
  }
}
