import {Injectable,inject} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {catchError,throwError,map} from 'rxjs';
export interface Producto {id:string;sku:string;nombre:string;categoria:string;codigoBarras:string;lote:string;costoCompra:number;precioVenta:number;stockActual:number;stockMinimo:number;esPerecedero:boolean;fechaVencimiento:string;activo:boolean}
@Injectable({providedIn:'root'}) export class ProductosService {
 private http=inject(HttpClient); private url='/api/productos';
 buscarProductos(termino='',categoria='',soloCriticos=false){return this.http.get<Producto[]>(this.url,{params:{termino,categoria,soloCriticos}})}
 verificarSku(sku:string){return this.http.get<Producto[]>(this.url,{params:{sku}}).pipe(map(p=>p.length>0))}
 crearProducto(data:Partial<Producto>){return this.http.post<Producto>(this.url,data).pipe(catchError(e=>throwError(()=>new Error(e.error?.error||'No se pudo guardar el producto'))))}
 actualizarProducto(id:string,data:Partial<Producto>){return this.http.patch<Producto>(`${this.url}/${id}`,data)}
 eliminar(id:string){return this.http.delete(`${this.url}/${id}`)}
 movimiento(id:string,cantidad:number){return this.http.post('/api/movimientos',{id,cantidad})}
}
