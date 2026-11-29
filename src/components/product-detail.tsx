"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { ZoomIn, Palette, Ruler, Info } from "lucide-react";
import Link from "next/link";
import { useCart } from "./cart-context";
import { colorsFor, euros, type Product } from "@/lib/catalog";
import {buyableVariant,initialProductVariant,variantAfterColorChange,remainingCartStock} from "@/lib/product-selection";
import {customerTapeAltImage} from "@/lib/customer-tape-images";
import {trackRubyMetaFunnel} from "@/lib/meta-pixel";
import {META_FUNNEL_EVENT} from "@/lib/meta-funnel-policy";
import BlackFridayBadge from "@/components/black-friday-badge";

export function ProductDetail({product,initialColor,initialLength}:{product:Product;initialColor?:string;initialLength?:string}){
  const groups=useMemo(()=>colorsFor(product),[product]);
  const colors=Array.from(groups.keys());
  const starting=initialProductVariant(product.variations,initialColor&&groups.has(initialColor)?initialColor:undefined,initialLength);
  const [color,setColor]=useState(starting?.color||colors[0]);
  const [length,setLength]=useState(initialLength&&product.variations.some(v=>v.length===initialLength)?initialLength:starting?.length||"");
  const [quantity,setQuantity]=useState(1);
  const [added,setAdded]=useState(false);
  const [galleryIndex,setGalleryIndex]=useState(0);
  const lightbox=useRef<HTMLDialogElement>(null);
  const {add,lines,loaded}=useCart();
  const purchasePanel=useRef<HTMLDivElement>(null);
  const [purchaseVisible,setPurchaseVisible]=useState(true);
  useEffect(()=>{
    const node=purchasePanel.current;
    if(!node||typeof IntersectionObserver==="undefined")return;
    const observer=new IntersectionObserver(([entry])=>setPurchaseVisible(entry.isIntersecting),{threshold:0.05});
    observer.observe(node);return ()=>observer.disconnect();
  },[]);
  const choices=groups.get(color)||[];
  const available=choices.filter(buyableVariant);
  const selected=length?choices.find(v=>v.length===length):available[0]||choices[0];
  const metaView=useRef("");
  useEffect(()=>{
    const track=()=>{
      if(!selected||metaView.current===product.slug)return;
      if(trackRubyMetaFunnel("ViewContent",[{id:selected.id,quantity:1,unitCents:Math.round(selected.price*100)}]))metaView.current=product.slug;
    };
    track();window.addEventListener(META_FUNNEL_EVENT,track);
    return ()=>window.removeEventListener(META_FUNNEL_EVENT,track);
  },[product.slug,selected?.id,selected?.price]);
  const otherLength=selected?.length==="45-50-cm"?"55-60-cm":"45-50-cm";
  const inStock=Boolean(selected&&buyableVariant(selected));
  const already=lines.find(line=>line.id===selected?.id)?.quantity||0;
  const stockLimit=remainingCartStock(selected,already);
  const safeQuantity=Math.max(1,Math.min(quantity,stockLimit||1));
  const canAdd=loaded&&inStock&&stockLimit>0;
  const addSelected=()=>{
    if(!selected||!canAdd)return;
    add(selected.id,safeQuantity,Math.round(selected.price*100));
    setAdded(true);
  };
  const extraCustomerPhoto=selected?customerTapeAltImage(product.slug,selected.color):null;
  const slides=[
    {src:selected?.image||product.image,label:"Ausgewählter Farbton",alt:product.name+" – Farbton "+(selected?.color_label||"")},
    ...(extraCustomerPhoto?[{src:extraCustomerPhoto,label:"Weitere Originalaufnahme",alt:product.name+" – weiterer Blick auf Farbton "+selected?.color_label}]:[]),
    ...(product.image!==(selected?.image||product.image)?[
      {src:product.image,label:"Kollektion / Illustration",alt:product.name+" – allgemeines Kollektionsbild (nicht verbindlicher Farbvergleich)"}
    ]:[])
  ];
  const slide=slides[Math.min(galleryIndex,slides.length-1)];
  return <div className="rh-detail rh-shell rh-detail-purchase-ready">
    <nav className="rh-breadcrumb" aria-label="Breadcrumb"><Link href="/">Startseite</Link><span>/</span>
      <Link href="/kollektionen/">Extensions</Link><span>/</span><span>{product.name}</span></nav>
    <div className="rh-detail-layout">
      <div className="rh-gallery">
        <div className="rh-gallery-main">
          <button type="button" className="rh-gallery-open" aria-label="Produktbild vergrößern"
            onClick={()=>lightbox.current?.showModal()}>
            <img id="rh-product-image" src={slide.src} alt={slide.alt} width={600} height={600}/>
            <span className="rh-gallery-magnify"><ZoomIn size={19}/> VERGRÖSSERN</span>
          </button>
          <span>RUBY HAIR / ORIGINAL COLLECTION</span>
          <BlackFridayBadge/>
        </div>
        <div className="rh-gallery-thumbs" role="group" aria-label="Produktbilder">
          {slides.map((item,i)=><button key={item.src} type="button"
            className="rh-gallery-thumb" aria-label={item.label+" anzeigen"} aria-pressed={galleryIndex===i}
            onClick={()=>setGalleryIndex(i)}><img src={item.src} alt=""/>
            <span>{item.label}</span></button>)}
        </div>
        <p className="rh-gallery-note">Der gewählte Farbton ist auf dem ersten Foto zu sehen. Zusätzliche Kollektionsbilder sind keine verbindliche Farbreferenz. Bildschirmfarben können abweichen.</p>
        <dialog ref={lightbox} className="rh-gallery-dialog" aria-label="Vergrößerte Produktansicht"
          onClick={event=>{if(event.target===lightbox.current)lightbox.current?.close()}}>
          <button type="button" className="rh-gallery-close" aria-label="Bildansicht schließen"
            onClick={()=>lightbox.current?.close()}>×</button>
          <img src={slide.src} alt={slide.alt}/>
          <p>{slide.label} · {selected?.color_label}</p>
        </dialog>
      </div>
      <section className="rh-product-info">
        <div className="rh-eyebrow">RUBY HAIR · 100 % ECHTHAAR</div>
        <h1>{product.name}</h1>
        <p className="rh-detail-summary">{product.intro}</p>
        <div className="rh-price" aria-live="polite">{selected?euros(selected.price):"In dieser Länge nicht verfügbar"}{selected&&<small className="rh-unit-price-label"> / Packung</small>}</div>
        <BlackFridayBadge hint/>
        <p className="rh-price-note">Der Preis gilt für die gewählte Farbe und Länge. Alle Preise inkl. 19 % MwSt., zzgl. 4,99 € DHL-Versand oder kostenlose Abholung in Essen. <Link href="/versand-zahlung/">Versand & Zahlung ↗</Link></p>
        <div className="rh-product-summary-tags"><span>{product.material}</span><span>{product.pack} / Packung</span></div>
        <fieldset id="rh-product-options" className="rh-choice"><legend>01 / WÄHLE DEINE FARBE <span>· {selected?.color_label}</span></legend>
          <div className="rh-color-options">
            {colors.map(value=>{
              const options=groups.get(value)||[];
              const first=options.find(buyableVariant)||options[0];
              const next=variantAfterColorChange(options,length);
              return <button key={value} className="rh-color-choice" type="button"
                aria-label={"Farbe "+first.color_label} aria-pressed={color===value}
                disabled={!options.some(buyableVariant)}
                onClick={()=>{setColor(value);setLength(next?.length||length);setQuantity(1);setAdded(false);setGalleryIndex(0)}}>
                <img src={first.image} alt="" loading="lazy"/><span>{first.color_label}</span>{!options.some(buyableVariant)?<small>Ausverkauft</small>:!next||!buyableVariant(next)?<small>Andere Länge verfügbar</small>:<small>{euros(next.price)}</small>}
              </button>;
            })}
          </div>
        </fieldset>
        <fieldset className="rh-choice"><legend>02 / WÄHLE DEINE LÄNGE</legend>
          <div className="rh-length-options">
            {Array.from(new Map(choices.map(v=>[v.length,v])).values()).map(v=>
              <button key={v.length} type="button" className="rh-length-choice"
                disabled={!choices.some(x=>x.length===v.length&&buyableVariant(x))}
                aria-pressed={selected?.length===v.length} onClick={()=>{setLength(v.length);setQuantity(1);setAdded(false)}}>
                {v.length_label}{!buyableVariant(v)&&<small>Ausverkauft</small>}
              </button>
            )}
          </div>
        </fieldset>
        <div className="rh-product-purchase" ref={purchasePanel} id="rh-product-purchase">
          <p className={"rh-availability"+(!inStock?" rh-not-available":"")} aria-live="polite">
            {!inStock?"Ausverkauft":stockLimit===0?"Verfügbare Menge bereits im Warenkorb":selected?.stock_quantity!=null?`Noch ${selected.stock_quantity} Packungen verfügbar`:"Verfügbar"}
          </p>
          <div className="rh-product-current-choice"><strong>{selected?.color_label||choices[0]?.color_label||"Farbe"} · {selected?.length_label||product.variations.find(v=>v.length===length)?.length_label||"Länge"}</strong><small>{product.pack} / Packung</small></div>
          <div className="rh-product-purchase-row">
            <div><label className="rh-qty-label" htmlFor="rh-quantity">Packungen</label>
              <div className="rh-qty-control"><button disabled={!canAdd||safeQuantity<=1} onClick={()=>{setQuantity(Math.max(1,safeQuantity-1));setAdded(false)}} aria-label="Menge verringern" type="button">−</button>
                <input id="rh-quantity" inputMode="numeric" type="number" min="1" max={Math.max(1,stockLimit)} disabled={!canAdd} value={safeQuantity}
                  onChange={e=>{setQuantity(Math.max(1,Math.min(stockLimit,Math.floor(Number(e.target.value)||1))));setAdded(false)}}/>
                <button disabled={!canAdd||safeQuantity>=stockLimit} onClick={()=>{setQuantity(safeQuantity+1);setAdded(false)}} aria-label="Menge erhöhen" type="button">+</button></div>
            </div>
            <div className="rh-product-subtotal" aria-live="polite"><small>Artikelpreis gesamt</small><strong>{selected?euros(Math.round(selected.price*100)*safeQuantity/100):"—"}</strong><small>inkl. MwSt., zzgl. Versand</small></div>
          </div>
          <button disabled={!canAdd} className="rh-buy-button" type="button" onClick={addSelected}>
            {!inStock?"AUSVERKAUFT":stockLimit===0?"MAXIMALE MENGE IM WARENKORB":"IN DEN WARENKORB"}<span aria-hidden="true">↗</span>
          </button>
          {added&&<div className="rh-product-added" role="status">Zum Warenkorb hinzugefügt. <Link className="rh-cart-link" href="/warenkorb">Warenkorb ansehen →</Link></div>}
          <p className="rh-shop-explain">PayPal · Klarna · Karte · DHL Versand innerhalb Deutschlands</p>
        </div>
        {!purchaseVisible&&loaded&&selected&&<div className="rh-mobile-product-bar">
          <div><small>{selected.color_label} · {selected.length_label}</small><strong>{euros(selected.price)} <small>/ Packung</small></strong></div>
          {added?<Link href="/warenkorb">Zum Warenkorb <span aria-hidden="true">↗</span></Link>:<a href="#rh-product-options">Auswahl ansehen <span aria-hidden="true">↗</span></a>}
        </div>}
        <div className="rh-guidance" aria-label="Hilfe bei Farb- und Längenauswahl">
          <details className="rh-guidance-item">
            <summary><Palette size={18} aria-hidden="true"/><span><strong>Farbberatung</strong><small>So findest du einen passenden Farbton</small></span><span className="rh-guidance-plus" aria-hidden="true">+</span></summary>
            <div className="rh-guidance-body">
              <div className="rh-guidance-shade"><img src={selected?.image || product.image} alt={"Ruby Hair Farbprobe " + (selected?.color_label || "")} loading="lazy"/><div><b>Deine Auswahl: {selected?.color_label}</b><p>Vergleiche die Farbprobe bei Tageslicht mit deinen eigenen Haarlängen, besonders an den Spitzen. Produktbilder dienen als Orientierung; Bildschirmfarben können abweichen.</p></div></div>
              <p><Info size={14} aria-hidden="true"/> Extensions hellen dein Eigenhaar nicht auf. Ein hellerer Farbton verändert nur den Look der hinzugefügten Strähnen.</p>
              <Link href="/kontakt/">Persönliche Farbberatung anfragen →</Link>
            </div>
          </details>
          <details className="rh-guidance-item">
            <summary><Ruler size={18} aria-hidden="true"/><span><strong>Längenberater</strong><small>{product.slug==="tape-in-extensions"?"45–50 cm oder 55–60 cm?":"55–60 cm im Keratin-Katalog"}</small></span><span className="rh-guidance-plus" aria-hidden="true">+</span></summary>
            <div className="rh-guidance-body">
              <div className="rh-guidance-lengths">
                {product.slug==="tape-in-extensions"&&<div><span className="rh-guidance-line rh-guidance-line-short" aria-hidden="true"/><b>45–50 cm</b><small>Meist etwa Brusthöhe, abhängig von Größe und Ansatzposition</small></div>}
                <div><span className="rh-guidance-line rh-guidance-line-long" aria-hidden="true"/><b>55–60 cm</b><small>Meist unterhalb der Brust, abhängig von Größe und Ansatzposition</small></div>
              </div>
              <p>Die Angaben beschreiben die Länge des Extensions-Produkts, nicht die zusätzlich gewonnene Haarlänge. Das sichtbare Ergebnis hängt von deiner Körpergröße, deinem Eigenhaar und der Einarbeitung ab.</p>
              <p className="rh-guidance-selected">Aktuell gewählt: <strong>{selected?.length_label || "Bitte Länge wählen"}</strong></p>
              <Link href="/kontakt/">Längenberatung anfragen →</Link>
            </div>
          </details>
        </div>
        <div className="rh-product-facts">
          <details open><summary>Produktdetails</summary>
            <ul><li>Material: {product.material}</li><li>Packungsinhalt: {product.pack}</li><li>Gewicht laut bisherigem Shop: 25 g</li><li>Farbe und Länge individuell auswählbar</li></ul>
          </details>
          <details><summary>Wie viele Packungen brauche ich?</summary>
            <p>Ruby Hair nennt zur Orientierung 2–4 Packungen bei dünnem Haar, 3–4 bei normalem Haar und 6–8 bei dickem Haar. Die richtige Menge hängt vom gewünschten Ergebnis ab.</p>
          </details>
          <details><summary>Pflege & Anwendung</summary><p>Wasche dein Haar schonend, bürste die Extensions vorsichtig und lege dich nicht mit nassem Haar schlafen. Unsere Hinweise zur täglichen Routine findest du im Hair Guide.</p>
            <Link href="/ratgeber/">Hair Guide ↗</Link></details>
          <details><summary>Beratung & Lieferung</summary><p>Du hast eine Frage zu Farbe, Länge, Methode oder Packungsanzahl? Kontaktiere Ruby Hair. Wir versenden innerhalb Deutschlands mit DHL für 4,99 € pro Bestellung. Weitere Informationen zu Lieferzeit, Zahlung und Widerruf findest du unter Versand & Zahlung.</p>
            <Link href="/kontakt/">Beratung kontaktieren ↗</Link> · <Link href="/versand-zahlung/">Versand & Zahlung ↗</Link></details>
        </div>
      </section>
    </div>
    <section className="rh-product-help" aria-label="Produktberatung und Pflege">
      <div className="rh-product-help-intro">
        <div className="rh-eyebrow">DEIN LOOK / DEINE ENTSCHEIDUNG</div>
        <h2>Noch Fragen zu<br/><em>deinen Extensions?</em></h2>
        <p>Die richtige Farbwahl und Pflege machen den Unterschied. Schau in den Hair Guide oder frage uns direkt.</p>
      </div>
      <div className="rh-product-help-links">
        <Link href="/ratgeber/">HAIR GUIDE & PFLEGE <span>↗</span></Link>
        <Link href="/kontakt/">FARBE & METHODE ANFRAGEN <span>↗</span></Link>
      </div>
    </section>
    <div className="rh-related-inline"><div className="rh-eyebrow">NOCH MEHR ENTDECKEN</div>
      <Link href={product.slug==="tape-in-extensions"?"/kollektionen/tape-in-extensions/?laenge="+otherLength:"/kollektionen/"}>{product.slug==="tape-in-extensions"?"Weitere Tape-in Längen ansehen →":"Alle Extensions ansehen →"}</Link></div>
  </div>;
}
