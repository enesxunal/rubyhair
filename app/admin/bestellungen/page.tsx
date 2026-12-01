import type {Metadata} from "next";
import Link from "next/link";
import {redirect} from "next/navigation";
import {ClipboardList,Clock3,ArrowUpRight,ShieldCheck,WalletCards} from "lucide-react";
import {isAdmin} from "@/lib/admin-auth";
import {orderListFilter,orderListWhere,orderListPresentation} from "@/lib/admin-order-list-policy";
import {getPrisma} from "@/lib/prisma";
import {isKnownOrderState,orderStates} from "@/lib/order-lifecycle";
import {publicCheckoutMode} from "@/lib/customer-checkout";
import {loadPurchaseAttributions} from "@/lib/admin-purchase-attribution";
import AdminPurchaseSource from "@/components/admin-purchase-source";
import AdminShell from "../admin-shell";
import {updateFulfillmentAction} from "../actions";
import {confirmPickupAction} from "../pickup-actions";
import {confirmManualKlarnaHandoverAction} from "../klarna-manual-actions";
import {dhlFailureText} from "@/lib/dhl-failure-policy";
import {createOrderDhlLabelAction,cancelOrderDhlLabelAction,validateOrderDhlAction,processQueuedDhlAction} from "../dhl-order-actions";

export const metadata:Metadata={title:"Bestellungen | Ruby Hair Verwaltung",robots:{index:false,follow:false}};
export const dynamic="force-dynamic";
export const runtime="nodejs";

const euro=(cents:number)=>new Intl.NumberFormat("de-DE",{style:"currency",currency:"EUR"}).format(cents/100);
const date=(value:Date)=>new Intl.DateTimeFormat("de-DE",{dateStyle:"medium",timeStyle:"short",timeZone:"Europe/Berlin"}).format(value);
const addressText=(value:unknown)=>{
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 const a=value as Record<string,unknown>;
 return ["firstName","lastName","street","address1","address2","postalCode","postcode","city","country"]
   .map(key=>typeof a[key]==="string"?a[key]:"").filter(Boolean).join(", ")||null;
};

export default async function AdminOrders({searchParams}:{searchParams:Promise<{filter?:string;seite?:string;manualKlarna?:string;dhl?:string;dhlCode?:string;dhlOrder?:string;pickup?:string}>}){
 if(!await isAdmin())redirect("/admin/login");
 const params=await searchParams;
 const filter=orderListFilter(params.filter);
 const requestedPage=Number(params.seite);
 const page=Number.isSafeInteger(requestedPage)&&requestedPage>0?Math.min(requestedPage,10000):1;
 const where=orderListWhere(filter);
 const db=getPrisma();
 // Count exactly the same predicate used by the list and analytics.
 const groups=await db.order.groupBy({by:["testOnly","status"],_count:{_all:true}});
 const confirmedCount=await db.order.count({where:orderListWhere("bestaetigt")});
 const realCount=groups.filter(g=>!g.testOnly).reduce((n,g)=>n+g._count._all,0);
 const closedCount=groups.filter(g=>!g.testOnly&&["cancelled","refunded"].includes(g.status)).reduce((n,g)=>n+g._count._all,0);
 const testCount=groups.filter(g=>g.testOnly).reduce((n,g)=>n+g._count._all,0);
 const openCount=Math.max(0,realCount-confirmedCount-closedCount);
 const count=filter==="bestaetigt"?confirmedCount:filter==="offen"?openCount:filter==="storniert"?closedCount:filter==="tests"?testCount:filter==="alle"?confirmedCount+openCount+closedCount+testCount:await db.order.count({where});
 const orders=await db.order.findMany({where,orderBy:[{createdAt:"desc"},{id:"asc"}],skip:(page-1)*20,take:20,include:{
   lines:{select:{quantity:true,unitPriceCents:true,lineTotalCents:true,variant:{select:{colorLabel:true,lengthLabel:true,product:{select:{name:true}}}}}},
   giftPurchases:{select:{id:true,amountCents:true,recipientName:true,delivery:true,recipientEmail:true,status:true,buyerMailStatus:true,recipientMailStatus:true}},
   payments:{select:{eventType:true,provider:true,providerEventId:true}},
   invoice:{select:{invoiceNumber:true}},
   shippingJob:{select:{status:true,trackingNumber:true,lastError:true,attemptCount:true}},
   notifications:{select:{stage:true,status:true}},
   statusEvents:{orderBy:{createdAt:"asc"},select:{createdAt:true,fromStatus:true,toStatus:true,reason:true}}
  }});
 // PDF bytes are fetched only by the protected download endpoint.
 const labels=orders.length?await db.shippingJob.findMany({where:{orderId:{in:orders.map(o=>o.id)},labelPdf:{not:null}},select:{orderId:true}}):[];
 const attribution=await loadPurchaseAttributions("order",orders.map(o=>o.id)).catch(()=>null);
 const labelOrderIds=new Set(labels.map(l=>l.orderId));
 const totalPages=Math.max(1,Math.ceil(count/20));
 const link=(p:number)=>"/admin/bestellungen?filter="+filter+"&seite="+p;
 return <AdminShell current="orders" title="Bestellübersicht." description="Bestätigte Bestellungen auf einen Blick. Zahlungsversuche, Stornierungen und Testdaten sind getrennt.">
  <div className="rh-admin-warning"><strong>Checkout-Modus: {publicCheckoutMode()==="disabled"?"Nur Vorbereitung":publicCheckoutMode()==="admin_test"?"Admin-Test":publicCheckoutMode()==="klarna_public"?"Klarna live":publicCheckoutMode()==="payments_public"?"PayPal + Klarna live":"Kunden"}.</strong> Klarna-Freigaben und bestätigte Zahlungen zählen als Bestellungen. Versand und Zahlungseinzug sind in den Bestelldetails sichtbar.</div>
  <details className="rh-admin-advanced-tools"><summary>Erweiterte Zahlungs- und Versandprüfung</summary><nav aria-label="Weitere Prüfwerkzeuge">
   <Link href="/admin/klarna-durum">Klarna-Zahlung prüfen (nur lesen)</Link>
   <Link href="/admin/dhl">DHL-Verbindung einrichten</Link>
   <Link href="/admin/erstattungen">Erstattungsstatus prüfen (nur lesen)</Link>
  </nav></details>
  {params.pickup&&<div className="rh-admin-warning">{params.pickup==="completed"?"Persönliche Abholung bestätigt.":"Abholung nicht abgeschlossen. Bitte Zahlungsstatus prüfen und erneut abgleichen."}</div>}
  {params.dhl==="validation"&&<div className="rh-admin-warning" role="status"><strong>DHL-Prüfung Bestellung #{/^\d{1,12}$/.test(params.dhlOrder||"")?params.dhlOrder:"–"}: </strong>{dhlFailureText(params.dhlCode)} <small>{/^DHL_[A-Z0-9_]{1,150}$/.test(params.dhlCode||"")?params.dhlCode:""}</small><p>Keine Buchung, keine Statusänderung.</p></div>}
  {params.dhl&&params.dhl!=="validation"&&<div className="rh-admin-warning">{params.dhl==="created"?"DHL-Versandetikett erstellt. PDF in der Bestellung herunterladen.":params.dhl==="canceled"?"DHL-Versandetikett storniert.": "DHL-Vorgang nicht abgeschlossen. Bitte Status prüfen; nicht erneut buchen, solange das Ergebnis unklar ist."}</div>}
  <div className="rh-admin-pill-row">
   <span className="rh-admin-stat-pill">{confirmedCount} bestätigte Bestellungen</span>
   <span className="rh-admin-stat-pill">{testCount} Testdatensätze</span>
  </div>
  <nav className="rh-admin-filters" aria-label="Bestellfilter">
   {[
    {value:"bestaetigt",label:"Bestätigte Bestellungen",count:confirmedCount},
    {value:"offen",label:"Nicht bestätigte Versuche",count:openCount},
    {value:"storniert",label:"Storniert / Erstattet",count:closedCount},
    {value:"tests",label:"Testbestellungen",count:testCount},
    {value:"alle",label:"Alle Datensätze",count:confirmedCount+openCount+closedCount+testCount}
   ].map(item=><Link key={item.value} href={"/admin/bestellungen?filter="+item.value}
       aria-current={filter===item.value?"page":undefined} className={filter===item.value?"is-active":undefined}>{item.label} ({item.count})</Link>)}
  </nav>
  {filter==="tests"&&<p className="rh-admin-muted"><Link href="/admin/bestellungen?filter=test-offen">Nur offene Testreservierungen</Link></p>}
  {orders.length===0?<div className="rh-admin-panel-card rh-admin-empty rh-studio-orders-empty">
      <span className="rh-studio-orders-empty-icon"><ClipboardList size={27}/></span><h2>Noch keine Bestelldatensätze</h2>
      <p>In diesem Filter liegen keine Bestellungen vor. Testdaten und Kundenbestellungen werden getrennt angezeigt.</p>
      <div className="rh-studio-orders-next">
       <Link href="/admin/zahlungen"><WalletCards size={16}/> Zahlungsintegration vorbereiten <ArrowUpRight size={15}/></Link>
       <Link href="/admin/produkte"><ShieldCheck size={16}/> Bestände prüfen <ArrowUpRight size={15}/></Link>
      </div>
     </div>:
   <section className="rh-admin-panel-card rh-admin-orders-card">
    <div className="rh-admin-card-title"><div><span>BESTELLÜBERSICHT</span><h2>{count} {filter==="bestaetigt"?"bestätigte Bestellungen":"Einträge"}</h2></div><span>Seite {page} von {totalPages}</span></div>
    <div className="rh-admin-orders-list">
     {orders.map(order=>{const presentation=orderListPresentation(order);return <details key={order.id} className="rh-admin-order-item">
      <summary><span className="rh-admin-order-number">#{order.orderNumber.toString()}<small>{date(order.createdAt)}</small>{order.deliveryMethod==="pickup"&&<small>Abholung vor Ort</small>}</span>
       <span className={"rh-admin-order-status rh-admin-order-state-"+presentation.tone}>{presentation.label}{presentation.provider&&<small>{presentation.provider}</small>}</span>
       <span className="rh-admin-order-source"><small>Herkunft</small><AdminPurchaseSource value={attribution?.get(order.id)} unavailable={attribution===null} compact/></span>
       <span className="rh-admin-order-total"><strong>{euro(order.totalCents)}</strong><small>Details ansehen ↗</small></span>
      </summary>
      <div className="rh-admin-order-expanded">
       <div className="rh-admin-order-meta"><p><strong>Datensatz-ID:</strong> {order.id}</p>
        <p><strong>Zahlungs- und Versandstatus:</strong> {isKnownOrderState(order.status)?orderStates[order.status]:order.status}</p>
        <p><strong>Bestellherkunft:</strong> <AdminPurchaseSource value={attribution?.get(order.id)} unavailable={attribution===null}/></p>
        <p><strong>Reservierung bis:</strong> {order.reservationExpiresAt?date(order.reservationExpiresAt):"Keine"}</p>
        <p><strong>Artikelwert:</strong> {euro(order.subtotalCents)} · <strong>Erfasster Versand:</strong> {euro(order.shippingCents)}</p>
        <p><strong>Kunde:</strong> {order.customerEmail||"Nicht erfasst"}</p>
        <p><strong>Rechnungsadresse:</strong> {addressText(order.billingAddress)||"Nicht erfasst"}</p>
        <p><strong>Lieferart:</strong> {order.deliveryMethod==="pickup"?"Abholung vor Ort · Klara Straße 19, 45130 Essen":order.lines.length?"DHL Versand":"Digital"}</p>
        {order.deliveryMethod!=="pickup"&&<p><strong>Lieferadresse:</strong> {addressText(order.shippingAddress)||"Nicht erfasst"}</p>}
        <p><strong>{order.deliveryMethod==="pickup"?"Abholung:":"Versand:"}</strong> {order.deliveryMethod==="pickup"?(order.status==="delivered"?"Persönlich abgeholt":"Abholung ausstehend"):order.lines.length?`${order.trackingCarrier||"Noch nicht versendet"} ${order.trackingNumber||""}`:"Rein digital – kein DHL-Paket"}</p>
        {order.invoice&&<p><a href={`/api/admin/customer-document?orderId=${order.id}&type=invoice`} target="_blank" rel="noopener noreferrer">Rechnung {order.invoice.invoiceNumber} herunterladen</a></p>}
        {order.deliveryMethod!=="pickup"&&order.shippingJob&&<p><strong>DHL Automatik:</strong> {order.shippingJob.status} {order.shippingJob.trackingNumber||""}</p>}
        {order.deliveryMethod==="dhl"&&order.shippingJob?.status==="needs_review"&&<div className="rh-admin-warning"><strong>DHL-Prüfung erforderlich</strong><p>{dhlFailureText(order.shippingJob.lastError)}</p><p>Fehler: {order.shippingJob.lastError||"Unbekannt"} · Versuche: {order.shippingJob.attemptCount}</p></div>}
        {labelOrderIds.has(order.id)&&<p><a href={`/api/admin/customer-document?orderId=${order.id}&type=label`} target="_blank" rel="noopener noreferrer">DHL Paketlabel PDF herunterladen</a></p>}
        {order.notifications.length>0&&<p><strong>Automatische E-Mails:</strong> {order.notifications.map(n=>n.stage+": "+n.status).join(" · ")}</p>}
        {order.fulfillmentNote&&<p><strong>Interne Notiz:</strong> {order.fulfillmentNote}</p>}</div>
       {!order.testOnly&&order.deliveryMethod==="dhl"&&order.shippingJob?.status==="needs_review"&&!order.trackingNumber&&!labelOrderIds.has(order.id)&&["payment_authorized","payment_confirmed","preparing"].includes(order.status)&&<form action={validateOrderDhlAction} className="rh-admin-fulfillment-form"><h3>DHL-Versanddaten kostenlos prüfen</h3><p>Prüft die gespeicherte Adresse und das berechnete Paketgewicht. Kein Etikett, keine Zahlung, kein erneuter Buchungsversuch.</p><input type="hidden" name="id" value={order.id}/><button type="submit">DHL-Vorprüfung starten</button></form>}
       {!order.testOnly&&order.deliveryMethod==="dhl"&&order.shippingJob?.status==="waiting_credentials"&&!order.trackingNumber&&!labelOrderIds.has(order.id)&&["payment_authorized","payment_confirmed","preparing"].includes(order.status)&&<form action={processQueuedDhlAction} className="rh-admin-fulfillment-form"><h3>DHL-Automatik jetzt ausführen</h3><p>Verarbeitet nur diese Bestellung mit der vorhandenen Automatik. Kostenpflichtiges Etikett, keine Versandbestätigung oder Klarna-Einzug.</p><input type="hidden" name="id" value={order.id}/><label><input type="checkbox" name="portalChecked" required/> Ich habe im DHL-Portal geprüft, dass kein Etikett für diese Bestellung existiert.</label><button type="submit">Automatik für diese Bestellung starten</button></form>}
       {!order.testOnly&&order.deliveryMethod==="dhl"&&order.lines.length>0&&order.paymentReference&&(order.status==="payment_authorized"?order.paymentReference.startsWith("KLARNA-HPP:")&&/^Klarna authorized: [0-9a-f-]{36}$/i.test(order.fulfillmentNote||""):["payment_confirmed","preparing"].includes(order.status)&&order.payments.some(p=>p.eventType==="PAYMENT.CAPTURE.COMPLETED"&&p.provider!=="manual"&&p.providerEventId.length>0))&&!order.trackingNumber&&["waiting_credentials","canceled"].includes(order.shippingJob?.status||"")&&<form action={createOrderDhlLabelAction} className="rh-admin-fulfillment-form">
        <h3>DHL Versandetikett erstellen</h3><p>Artikelgewicht: {order.lines.reduce((sum,l)=>sum+l.quantity*25,0)} g. Bitte das tatsächliche Gesamtgewicht inklusive Verpackung eingeben. Kostenpflichtige Buchung; noch keine Versandbestätigung.</p>
        <input type="hidden" name="id" value={order.id}/><label>Paketgewicht inkl. Verpackung (g)<input type="number" name="weightG" min={order.lines.reduce((sum,l)=>sum+l.quantity*25,0)+1} max={31500} step={1} required/></label><label><input type="checkbox" name="confirmed" required/> Kostenpflichtiges DHL-Etikett erstellen</label><button type="submit">Versandetikett erstellen</button>
       </form>}
       {!order.testOnly&&order.deliveryMethod==="dhl"&&["payment_confirmed","preparing","payment_authorized"].includes(order.status)&&["label_created","awaiting_handover"].includes(order.shippingJob?.status||"")&&order.shippingJob?.trackingNumber&&<form action={cancelOrderDhlLabelAction} className="rh-admin-fulfillment-form">
        <h3>DHL Versandetikett stornieren</h3><p>Nur vor Tagesabschluss und tatsächlicher Paketübergabe. Stornierung wird bei DHL geprüft.</p><input type="hidden" name="id" value={order.id}/><label><input type="checkbox" name="confirmed" required/> Dieses Etikett stornieren</label><button type="submit">Versandetikett stornieren</button>
       </form>}
       {!order.testOnly&&order.deliveryMethod==="dhl"&&order.status==="payment_authorized"&&order.shippingJob?.status!=="order_cancel_review"&&order.paymentReference?.startsWith("KLARNA-HPP:")&&
         <form action={confirmManualKlarnaHandoverAction} className="rh-admin-fulfillment-form">
          <h3>{["label_created","awaiting_handover"].includes(order.shippingJob?.status||"")?"DHL-Label vorhanden – reale Paketübergabe bestätigen":"Klarna: DHL-Versand manuell abschließen"}</h3>
          <p>Nur wenn du das echte Paket bereits bei DHL abgegeben hast. Bei Klarna wird ein noch nicht eingezogener Betrag erst nach der bestätigten Übergabe eingezogen und verifiziert. Niemals nur wegen eines gedruckten Labels bestätigen.</p>
          <input type="hidden" name="id" value={order.id}/>
          <label>DHL-Sendungsnummer<input name="tracking" required minLength={8} maxLength={60} placeholder="DHL Tracking-Nummer" defaultValue={order.shippingJob?.trackingNumber||""} readOnly={["label_created","awaiting_handover"].includes(order.shippingJob?.status||"")}/></label>
          <label style={{display:"flex",gap:9,alignItems:"center"}}>
           <input name="parcelHandedOver" type="checkbox" required/>
           Ich bestätige, dass das Paket tatsächlich an DHL übergeben wurde und die Sendungsnummer korrekt ist.
          </label>
          <button type="submit">Paketübergabe bestätigen und Klarna-Einzug prüfen</button>
         </form>}
       {order.deliveryMethod==="pickup"&&!order.testOnly&&["payment_authorized","payment_confirmed","preparing"].includes(order.status)&&["pickup_waiting","pickup_handover"].includes(order.shippingJob?.status||"")&&<form action={confirmPickupAction} className="rh-admin-fulfillment-form">
        <h3>Persönliche Abholung</h3><p>Nur nach tatsächlicher Übergabe der Ware bestätigen. Bei Klarna wird der Einzug erst dann geprüft.</p>
        <input type="hidden" name="id" value={order.id}/><label><input type="checkbox" name="handedOver" required/> Ware wurde persönlich an den Kunden übergeben.</label><button type="submit">Abholung bestätigen</button>
       </form>}
       <h3>Positionen</h3>
       <div className="rh-admin-table-wrap"><table><thead><tr><th>Artikel</th><th>Variante</th><th>Menge</th><th>Einzelpreis</th><th>Summe</th></tr></thead>
        <tbody>{order.lines.map((line,i)=><tr key={i}>
         <td>{line.variant.product.name}</td>
         <td>{line.variant.colorLabel} · {line.variant.lengthLabel}</td>
         <td>{line.quantity}</td><td>{euro(line.unitPriceCents)}</td><td>{euro(line.lineTotalCents)}</td>
        </tr>)}
        {order.giftPurchases.map(gift=><tr key={gift.id}><td>Digitaler Geschenkgutschein</td>
          <td>Für {gift.recipientName} · {gift.delivery==="email"?"E-Mail":"Download"} · {gift.status}</td>
          <td>1</td><td>{euro(gift.amountCents)}</td><td>{euro(gift.amountCents)}</td></tr>)}
        </tbody>
       </table></div>
       {order.giftPurchases.length>0&&<p className="rh-admin-muted">Gutscheinversand: {order.giftPurchases.map(g=>`${g.recipientName}: ${g.buyerMailStatus}${g.delivery==="email"?` / Empfänger ${g.recipientMailStatus}`:""}`).join(" · ")}</p>}
       {(()=>{
        const paid= !order.testOnly&&Boolean(order.paymentReference)&&order.payments.some(p=>p.eventType==="PAYMENT.CAPTURE.COMPLETED"&&p.provider!=="manual"&&p.providerEventId.length>0);
        const next=order.status==="payment_confirmed"&&(!order.shippingJob||order.shippingJob.status!=="label_created")?"preparing":order.status==="preparing"?"shipped":order.status==="shipped"?"delivered":null;
        return order.deliveryMethod==="dhl"&&paid&&next&&order.lines.length>0&&!["submitting","canceling","needs_review"].includes(order.shippingJob?.status||"")?<form action={updateFulfillmentAction} className="rh-admin-fulfillment-form">
          <h3>Versandstatus bearbeiten</h3><p>Nur nach verifiziertem Zahlungseingang. Statusänderungen werden protokolliert.</p>
          <input type="hidden" name="id" value={order.id}/>
          <input type="hidden" name="next" value={next}/>
          {next==="shipped"&&<><label>Versanddienst<input name="carrier" required maxLength={65} placeholder="z. B. DHL"/></label>
            <label>Sendungsnummer<input name="tracking" required minLength={4} maxLength={120} placeholder="Tracking-Code"/></label></>}
          {next==="shipped"&&<label style={{display:"flex",gap:9,alignItems:"center"}}><input type="checkbox" name="parcelHandedOver" required/> Ich bestätige die tatsächliche Übergabe an DHL und die richtige Sendungsnummer. Die Versandbestätigung geht an den Kunden.</label>}
                    <label>Interne Notiz (optional)<input name="note" maxLength={200} placeholder="Versandhinweis"/></label>
          <button type="submit">{next==="preparing"?"In Bearbeitung setzen":next==="shipped"?"Als versendet markieren":"Als zugestellt markieren"}</button>
        </form>:null;
       })()}
       <h3>Statusverlauf</h3>
       {order.statusEvents.length?<ol className="rh-admin-status-timeline">{order.statusEvents.map((event,i)=><li key={i}><Clock3 size={15}/>
          <span>{date(event.createdAt)} — {isKnownOrderState(event.toStatus)?orderStates[event.toStatus]:event.toStatus}
           <small>{event.reason}</small></span></li>)}</ol>:<p className="rh-admin-muted">Kein Statusverlauf aufgezeichnet.</p>}
      </div>
     </details>})}
    </div>
   </section>}
  {totalPages>1&&<nav className="rh-admin-pagination" aria-label="Bestellseiten">
   {page>1&&<Link href={link(page-1)}>Vorherige Seite</Link>}
   <span>Seite {page} / {totalPages}</span>
   {page<totalPages&&<Link href={link(page+1)}>Nächste Seite <ArrowUpRight size={13}/></Link>}
  </nav>}
 </AdminShell>;
}
