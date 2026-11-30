// Persist fixed diagnostic codes only. Never store DHL free-text messages, addresses,
// credentials, document URLs, or raw response bodies in a shipping job.
export class DhlShipmentError extends Error {
 constructor(public readonly reason:string){super(reason);this.name="DhlShipmentError"}
}
type ValidationItem={property?:unknown;validationState?:unknown;validationMessage?:unknown};
type ResponseItem={sstatus?:{status?:unknown};validationMessages?:ValidationItem[]};
const categories=["WEIGHT_MIN","WEIGHT","POSTAL_CODE","HOUSE_NUMBER","STREET","CITY","RECIPIENT","SHIPPER","BILLING","PRODUCT","SHIP_DATE","SERVICE","OTHER"] as const;
function category(message:ValidationItem):typeof categories[number]{
 const field=typeof message.property==="string"?message.property.toLowerCase():"";
 const text=typeof message.validationMessage==="string"?message.validationMessage.toLowerCase():"";
 if(/weight|gewicht/.test(field)||/weight|gewicht/.test(text))return /minim|mindestens|mindest|too low|too small|zu gering|zu niedrig/.test(text)?"WEIGHT_MIN":"WEIGHT";
 if(/postalcode|postcode|postleitzahl/.test(field))return "POSTAL_CODE";
 if(/house|hausnummer/.test(field))return "HOUSE_NUMBER";
 if(/street|stra.e/.test(field))return "STREET";
 if(/city|ort$/.test(field))return "CITY";
 if(/consignee|recipient/.test(field))return "RECIPIENT";
 if(/shipper|sender/.test(field))return "SHIPPER";
 if(/billing/.test(field))return "BILLING";
 if(/product/.test(field))return "PRODUCT";
 if(/shipdate/.test(field))return "SHIP_DATE";
 if(/service/.test(field))return "SERVICE";
 return "OTHER";
}
export function dhlValidationFailure(http:number,body:unknown):string|null{
 const items=body&&typeof body==="object"&&Array.isArray((body as {items?:unknown}).items)?(body as {items:ResponseItem[]}).items:[];
 const item=items.length===1?items[0]:undefined;
 const messages=items.flatMap(i=>Array.isArray(i?.validationMessages)?i.validationMessages:[]).filter(m=>m&&m.validationState==="Error");
 if(http>=200&&http<300&&item?.sstatus?.status===200&&!messages.length)return null;
 const flags=[...new Set(messages.map(category))].slice(0,5);
 const status=Number.isInteger(http)&&http>=100&&http<=599?http:0;
 return "DHL_DRY_RUN_REJECTED_"+status+(flags.length?"_"+flags.join("_"):"");
}
const knownReasons=new Set(["DHL_CREDENTIALS_MISSING","DHL_HOUSE_NUMBER_REQUIRES_REVIEW","DHL_SHIPMENT_INPUT_INVALID","DHL_AUTH_FAILED","DHL_AUTH_INVALID","DHL_LABEL_CREATION_DISABLED","DHL_SENDER_NOT_APPROVED","DHL_LABEL_RESPONSE_NEEDS_REVIEW","DHL_VALIDATION_UNAVAILABLE","DHL_PACKAGE_WEIGHT_NOT_CONFIGURED","DHL_ORDER_NOT_ELIGIBLE","DHL_ADDRESS_INVALID"]);
export function safeDhlFailure(error:unknown):string{
 if(!(error instanceof DhlShipmentError))return "DHL_UNKNOWN_NEEDS_REVIEW";
 const code=error.reason;
 if(knownReasons.has(code)||/^DHL_LABEL_REQUEST_NEEDS_REVIEW_[1-5][0-9]{2}$/.test(code)||/^DHL_DRY_RUN_REJECTED_(?:[1-5][0-9]{2}|0)(?:_(?:WEIGHT_MIN|WEIGHT|POSTAL_CODE|HOUSE_NUMBER|STREET|CITY|RECIPIENT|SHIPPER|BILLING|PRODUCT|SHIP_DATE|SERVICE|OTHER)){0,5}$/.test(code))return code;
 return "DHL_UNKNOWN_NEEDS_REVIEW";
}
export function dhlFailureText(code:string|null|undefined):string{
 if(!code)return "Kein Fehler aufgezeichnet.";
 if(code==="DhlShipmentError")return "Frühere DHL-Antwort nicht eindeutig protokolliert. Vor erneuter Buchung DHL-Portal abgleichen.";
 if(code==="DHL_VALIDATION_OK")return "DHL hat die Versanddaten akzeptiert. Kein Etikett gebucht.";
 if(code.includes("DHL_DRY_RUN_REJECTED")&&code.includes("WEIGHT_MIN"))return "DHL lehnt das Mindestgewicht ab. Tatsächliches Paketgewicht und Vertragsprodukt prüfen.";
 if(code.includes("DHL_DRY_RUN_REJECTED")&&code.includes("WEIGHT"))return "DHL lehnt die Gewichtsangabe ab. Tatsächliches Paketgewicht prüfen.";
 if(code.startsWith("DHL_DRY_RUN_REJECTED"))return "DHL lehnt die Versanddaten bei der kostenlosen Vorprüfung ab. Fehlercode und betroffene Felder prüfen.";
 if(code.includes("AUTH"))return "DHL-Anmeldung oder Versandberechtigung prüfen.";
 if(code.includes("HOUSE_NUMBER")||code==="DHL_ADDRESS_INVALID")return "Lieferadresse und Hausnummer prüfen.";
 if(code.includes("LABEL")||code.includes("UNKNOWN"))return "Buchungsergebnis unklar. DHL-Portal abgleichen, kein Etikett erneut buchen.";
 return "DHL-Vorgang prüfen.";
}
