"""Builds demo-store-tools.html: the real Store Tools page with a fake in-browser backend (any PIN works,
nothing is saved anywhere). Used for the claude.ai demo artifact."""
import base64, json, pathlib
here = pathlib.Path(__file__).parent; root = here.parent
src = (root / "public/food-stock/index.html").read_text()
menu = (here / "menu.js").read_text()
def b64(path, mime): return f"data:{mime};base64," + base64.b64encode(path.read_bytes()).decode()
logo = b64(root / "public/img/logo-orange.png", "image/png")
photos = {f.name: b64(f, "image/jpeg") for f in (root / "public/img/food").glob("*.jpg")}
fake = r"""
const FOOD_PHOTOS = %s;
const PH = {}; const DEMO_PH = id => PH[id] || "";
function menuPhoto(f, key){
  const e = swEdits[key||f.name] || {};
  if(e.photo === "none") return "";
  if(e.photo) return PH[e.photo] || "";
  return f.photo ? (FOOD_PHOTOS[f.photo] || "") : "";
}
(function(){
  const DB = { food:{items:{},prices:{},edits:{},toppings:null,custom:[],order:{},makers:{},newMakers:[],variants:{},deleted:{},groups:[],removed:{"Ribeye":true},hot:{},hotTime:{},specials:{"Smoked Pulled Pork":{on:true,prices:[["Per lb","7.99"]],until:"2026-12-31T20:00"}}},
    sales:{on:true,items:[{id:"s1",name:"Spotted Cow 12pk Cans",price:"15.99",was:"18.99",note:"While supplies last",photo:""}]},
    seasonal:{on:true,title:"Christmas",items:[{id:"c1",name:"Ham Dinner Tray",price:"39.99",note:"Order by Dec 20",photo:""}]},
    hours:{weekly:null,overrides:[{date:"2026-12-25",closed:true,open:"",close:"",note:"Merry Christmas! See You Friday"}]},
    notify:{on:true,delayMin:60,form:{title:"Email Me When Back",intro:"We'll send you one email when it's back in stock.",button:"Email Me",thanks:"Got it! We'll email you when it's back.",emailSubject:"{item} Is Back in Stock at The Beer Depot",emailHeading:"It's Back in Stock!",emailNote:"Stop in or give us a call to grab it.",emailLink:"See What's In Stock",fields:[{id:"f1",label:"Name",type:"text",required:true},{id:"f2",label:"Phone Number",type:"tel",required:false}]},items:[{key:"k:Blanton's Single Barrel 750ml",name:"Blanton's Single Barrel 750ml",count:3,people:[{email:"jim@example.com",at:"2026-11-05T15:00:00Z"},{email:"sara@example.com",at:"2026-11-05T16:10:00Z"},{email:"dave@example.com",at:"2026-11-04T12:00:00Z"}]},{key:"f:Smoked Lasagna",name:"Smoked Lasagna",count:1,people:[{email:"pat@example.com",at:"2026-11-05T17:30:00Z"}]}],sent:[{at:"2026-11-04T14:05:00Z",name:"Spotted Cow 12pk Cans",count:2}]},
    layout:{items:[],groups:["Beer - Domestic","Beer - Craft","Hard Seltzer","Whiskey","Bourbon","Vodka","Wine - Red","Wine - White","Tequila","Cigars (Not Shown)","Craft Cans","Kombucha"]},
    site:{hotHam:{on:true,day:0,days:[0],from:"09:00",until:"15:00",text:"Hot Ham Available Now Until {until}"},announce:{on:true,text:"Now Taking Thanksgiving Orders: Smoked Turkeys and Hams",link:"#catering",color:"red",until:""},
      text:{"heroTitle": "See what's on our shelves", "searchHint": "Search Tito's, Spotted Cow, ribs\u2026", "madeHereIntro": "Smoked and cooked right here at The Beer Depot. Grab it from the cooler and take it home.", "cateringTitle": "Party & Catering Orders", "cateringText": "Feeding a crowd? We'll smoke it for you. Order ribs, pulled pork, pulled chicken, mac & cheese, sides and more for your party, game day or event.", "cateringButton": "Call to Order", "saleIntro": "Deals this week, while they last.", "localIntro": "Meat, cheese and bakery from local makers.", "outdoorIntro": "", "newIntro": "Just came in over the last two weeks.", "allocNote": "Hard-to-Find Bottles. Once They're Gone, They're Gone.", "allocRules": "Stock Updates Live \u00b7 First Come, First Served \u00b7 No Reservations", "clubTitle": "Join the Bourbon Club", "clubText": "Every Thursday at 5 PM, get our list of allocated bottles in stock.", "clubDone": "You're in! Watch for our email Thursday at 5 PM.", "requestTitle": "Don't See It? Ask Us to Bring It In.", "requestText": "Tell us what you'd like us to carry. We read every request and will call you if we get it in.", "gateTitle": "Are you 21 or older?", "gateText": "This site lists beer and spirits. You must be 21 to see them.", "gateYes": "Yes, I'm 21 or older", "gateNo": "No, just show me the food", "clubPageTitle": "Join the Bourbon Club", "clubPageLede": "Every Thursday at 5 PM, get our list of allocated bottles in stock.", "clubPageSub": "Hard-to-find bottles go fast. Be the first to know what's on the shelf.", "clubPageFine": "One email a week, only on weeks we have bottles. First come, first served, in store only. Unsubscribe anytime.", "clubPageDone": "Watch for our email Thursday at 5 PM.", "thcNote": "A new federal law takes effect December 11, 2026 that ends sales of most hemp-derived THC drinks. We'll carry them until then, while supplies last."},info:{phone:"262-696-4602",address:"N27 W26 N26980 Prospect Ave, Pewaukee, WI 53072"},settings:{newDays:14,thcUntil:"2026-12-11",thcNoteOn:true,newCount:20,showCount:20,allocCount:10,sodaAlwaysIn:true},email:{fromName:"The Beer Depot",replyTo:"bourbon@beerdepotpewaukee.com",footer:""},social:{on:false,facebook:"",instagram:"",tiktok:"",x:"",youtube:""},colors:{main:"#F26B1D",dark:"#2B1A10",light:"#F3ECE3"},images:{logo:"",icon:""}},
    activity:[{at:"2026-11-05T22:10:00Z",who:"Jake",staff:"s1",text:"Smoked Ribs: Out of Stock"},{at:"2026-11-05T20:02:00Z",who:"Jake",staff:"s1",text:"Changed a one-day hours change"},{at:"2026-11-05T18:30:00Z",who:"Owner",staff:"",text:"Put Smoked Pulled Pork on special"}],
    rules:{hide:{"Busch Light 30pk cans":true},move:{}},
    staff:[{id:"s1",name:"Jo",pin:"1111",tabs:["food","hours"],on:true},{id:"s2",name:"Dave",pin:"2222",tabs:["food"],on:true},{id:"s3",name:"Scott",pin:"3333",tabs:["food"],on:true},{id:"s4",name:"Heather",pin:"4444",tabs:["food"],on:true},{id:"s5",name:"Mia (Manager)",pin:"5555",tabs:[],on:true,manager:true}],
    club:{sending:true,members:[{email:"jim@example.com",joined:"2026-11-03T15:00:00Z",source:"sign"},{email:"sara@example.com",joined:"2026-11-04T18:20:00Z",source:"web"}]} };
  Object.defineProperty(window,"__DEMO_STAFF",{get:()=>DB.staff});
  const now = Date.now();
  const report = { seen:{}, badges:{nofind:2,top:0,requests:1}, week:"2026-W45", thisWeek:"2026-W45", prevWeek:"2026-W44", totalSearches:41,
    top:[{q:"titos",n:9,last:now},{q:"spotted cow",n:7,last:now},{q:"ribs",n:5,last:now}],
    noResults:[{q:"white claw mango",none:3,lastNone:now},{q:"blanton",none:2,lastNone:now}],
    requests:[{item:"Weihenstephaner Hefeweissen",name:"Dave",phone:"262-555-0142",at:new Date().toISOString()}] };
  const ok = (o,s)=>new Response(JSON.stringify(o),{status:s||200,headers:{"content-type":"application/json"}});
  const realFetch = window.fetch.bind(window);
  window.fetch = async (url, opt) => {
    url = String(url); const post = opt && opt.method === "POST"; const b = post ? JSON.parse(opt.body) : {};
    if(url.startsWith("/api/food-stock")){
      if(!post) return ok(DB.food);
      const f = DB.food;
      if(b.check) return ok({ok:true});
      if(b.action==="photo"){ const id = "demo"+Date.now().toString(36); PH[id] = b.data; return ok({ok:true,photo:id}); }
      if(b.action==="toppings"){ f.toppings = b.list; return ok({ok:true,...f}); }
      if(b.action==="edit"){ const e = {...(f.edits[b.name]||{})}; if(b.group!=null){ if(b.group) e.group = b.group; else delete e.group; } if(b.desc!=null) e.desc = b.desc; if(b.tag!=null) e.tag = b.tag; if(typeof b.gf==="boolean") e.gf = b.gf; if(b.extras) e.extras = b.extras; if(b.desc!=null){ const c = f.custom.find(x=>x.name===b.name.replace(/^Outdoor: /,"")); if(c) c.desc = b.desc; }
        if(b.label) e.label = b.label; else delete e.label;
        if("photo" in b){ if(b.photo) e.photo = b.photo; else delete e.photo; }
        if(Object.keys(e).length) f.edits[b.name] = e; else delete f.edits[b.name];
        if(Array.isArray(b.prices)) f.prices[b.name] = b.prices;
        return ok({ok:true,...f}); }
      if(b.action==="addItem"){ const n = "c-"+Date.now().toString(36); f.custom.push(b.outdoor?{name:n,label:b.label,outdoor:true,desc:b.desc}:b.maker?{name:n,label:b.label,maker:b.maker,desc:b.desc}:{name:n,label:b.label,group:b.group,desc:b.desc}); const k = b.outdoor?"Outdoor: "+n:n; f.prices[k] = b.prices; f.items[k] = true; if(b.gf===true && !b.outdoor && !b.maker){ f.edits = f.edits||{}; f.edits[n] = {...(f.edits[n]||{}), gf:true}; } return ok({ok:true,...f}); }
      if(b.action==="maker"){ f.makers[b.key] = {name:b.name,where:b.where,note:b.note,restock:b.restock}; return ok({ok:true,...f}); }
      if(b.action==="addMaker"){ f.newMakers.push({id:"m-"+Date.now().toString(36),name:b.name,where:b.where}); return ok({ok:true,...f}); }
      if(b.action==="deleteMaker"){ f.newMakers = f.newMakers.filter(m=>m.id!==b.key); f.custom = f.custom.filter(c=>c.maker!==b.key); return ok({ok:true,...f}); }
      if(b.action==="order"){ f.order[b.group] = b.names; return ok({ok:true,...f}); }
      if(b.action==="removeItem"){ f.removed[b.name] = true; delete f.specials[b.name]; return ok({ok:true,...f}); }
      if(b.action==="restoreItem"){ delete f.removed[b.name]; return ok({ok:true,...f}); }
      if(b.action==="deleteItem"){ const id = b.name.replace(/^Outdoor: /,""); if(!id.startsWith("c-")) f.deleted[b.name] = true; f.custom = f.custom.filter(x=>x.name!==id); delete f.removed[b.name]; return ok({ok:true,...f}); }
      if(b.action==="groups"){ f.groups = b.list.map((g,i)=>Object.assign({},g,{key:g.key||("g-"+Date.now().toString(36)+i)})); return ok({ok:true,...f}); }
      if(b.action==="variants"){ f.variants[b.name] = b.list; return ok({ok:true,...f}); }
      if(b.action==="hot"){ f.hot = f.hot||{}; if(!b.on) delete f.hot[b.name]; else { let u = b.until; if(b.time){ f.hotTime = f.hotTime||{}; f.hotTime[b.name] = b.time; } if(!u){ const n = new Date(), p = x=>String(x).padStart(2,"0"), d0 = n.getFullYear()+"-"+p(n.getMonth()+1)+"-"+p(n.getDate()); u = d0+"T"+((f.hotTime||{})[b.name]||"19:00"); } f.hot[b.name] = {on:true,until:u}; } return ok({ok:true,...f}); }
      if(b.action==="special"){ if(!b.on) delete f.specials[b.name]; else { if(!b.prices.length) return ok({error:"Enter a special price."},400); f.specials[b.name] = {on:true,prices:b.prices,until:b.until}; } return ok({ok:true,...f}); }
      if(typeof b.inStock === "boolean"){ f.items[b.name] = b.inStock; return ok({ok:true,...f}); }
      return ok({ok:true,...f});
    }
    if(url.startsWith("/api/stock")) return ok({items:SAMPLE_ITEMS,updated:new Date().toISOString()});
    if(url.startsWith("/api/sales")){ if(!post) return ok(DB.sales);
      if(b.action==="photo"){ const id = "demo"+Date.now().toString(36); PH[id] = b.data; return ok({ok:true,photo:id}); }
      if(b.action==="save") DB.sales = {on:!!b.on,until:b.until||"",items:b.items,updated:new Date().toISOString()};
      return ok({ok:true,...DB.sales}); }
    if(url.startsWith("/api/seasonal")){ if(!post) return ok(DB.seasonal);
      if(b.action==="photo"){ const id = "demo"+Date.now().toString(36); PH[id] = b.data; return ok({ok:true,photo:id}); }
      if(b.action==="save") DB.seasonal = {on:!!b.on,until:b.until||"",title:(b.title||"Seasonal"),items:b.items,updated:new Date().toISOString()};
      return ok({ok:true,...DB.seasonal}); }
    if(url.startsWith("/api/hours")){ if(post && b.action==="save"){ if(b.weekly) DB.hours.weekly=b.weekly; if(b.overrides) DB.hours.overrides=b.overrides.slice().sort((x,y)=>x.date<y.date?-1:1); }
      return ok({ok:true,...DB.hours}); }
    if(url.startsWith("/api/notify")){ const n = DB.notify;
      if(b.action==="settings"){ n.on = !!b.on; if(b.delayMin!=null) n.delayMin = +b.delayMin; }
      if(b.action==="form"){ n.form = Object.assign({},n.form,b.form); n.form.fields = (b.form.fields||[]).map((f,i)=>Object.assign({},f,{id:"f"+(i+1)})); }
      if(b.action==="previewEmail"){ const x = Object.assign({},n.form,b.form), q = t=>String(t).replace(/</g,"&lt;").replace(/\n/g,"<br>");
        return ok({subject:String(x.emailSubject).replace(/\{item\}/gi,"(Sample) Blanton's Single Barrel 750ml"),html:`<body style="margin:0;background:#F3EBE2;font-family:Arial"><div style="max-width:560px;margin:0 auto;padding:20px"><div style="background:#2B1B12;border-radius:14px;padding:22px;color:#E8D9CC"><h1 style="margin:0 0 8px;color:#F26B1D;font-size:26px">${q(x.emailHeading)}</h1><p style="color:#fff;font-size:20px;font-weight:bold">(Sample) Blanton's Single Barrel 750ml</p><p>${q(x.emailNote)}</p><p style="color:#fff;font-weight:bold">${q(x.emailLink)} · 262-696-4602</p></div><p style="font-size:12px;color:#7A6B60">The Beer Depot · N27 W26 N26980 Prospect Ave, Pewaukee, WI 53072<br>You asked us to email you when this item came back. Unsubscribe</p></div></body>`}); }
      if(b.action==="clear") n.items = n.items.filter(i=>i.key!==b.key);
      if(b.action==="removeEmail"){ const it = n.items.find(i=>i.key===b.key); if(it){ it.people = it.people.filter(p=>p.email!==b.email); it.count = it.people.length; } n.items = n.items.filter(i=>i.count); }
      return ok({ok:true,ready:true,defaults:{title:"Email Me When Back",intro:"We'll send you one email when it's back in stock.",button:"Email Me",thanks:"Got it! We'll email you when it's back.",emailSubject:"{item} Is Back in Stock at The Beer Depot",emailHeading:"It's Back in Stock!",emailNote:"Stop in or give us a call to grab it.",emailLink:"See What's In Stock",fields:[]},...n}); }
    if(url.startsWith("/api/layout")){ const l = DB.layout;
      if(b.action==="save") l.items = b.items.map(x=>Object.assign({},x,{name:x.name||undefined}));
      if(b.action==="reset") l.items = [];
      return ok({ok:true,items:l.items,groupNames:l.groups,groupError:"",builtin:{"made-here":"Made Here","on-sale":"On Sale","seasonal":"Seasonal","local-favorites":"Local Favorites","grilling-outdoor":"Grilling & Outdoor","new-arrivals":"New Arrivals",cocktails:"Ready to Drink Cocktails",beer:"Beer",nonalc:"Non-Alcoholic",seltzer:"Hard Seltzers",thc:"THC",whiskey:"Whiskey & Bourbon",wine:"Wine",tequila:"Tequila",vodka:"Vodka",brandy:"Brandy",gin:"Gin",rum:"Rum",liqueur:"Liqueur",mixers:"Soda & Mixers"}}); }
    if(url.startsWith("/api/site")){ if(b.action==="save"){ for(const k of ["hotHam","announce"]) if(b[k]) DB.site[k] = Object.assign({},b[k]); if(b.text) for(const k in b.text) DB.site.text[k] = b.text[k]; if(b.info) DB.site.info = b.info; if(b.settings) DB.site.settings = {newDays:+b.settings.newDays,thcUntil:b.settings.thcUntil,newCount:+b.settings.newCount,showCount:+b.settings.showCount,allocCount:+b.settings.allocCount,sodaAlwaysIn:b.settings.sodaAlwaysIn,thcNoteOn:b.settings.thcNoteOn}; if(b.email) DB.site.email = b.email; if(b.social) DB.site.social = b.social; if(b.colors) DB.site.colors = b.colors.reset ? {main:"#F26B1D",dark:"#2B1A10",light:"#F3ECE3"} : Object.assign({},b.colors,{until:b.colors.until||undefined}); }
      if(b.action==="image"){ if(b.reset) DB.site.images[b.kind] = ""; else { const id = b.kind+Date.now().toString(36); PH[id] = b.data; DB.site.images[b.kind] = id; } }
      return ok({ok:true,...DB.site}); }
    if(url.startsWith("/api/login")){
      if(b.action==="status") return ok({ownerSet:true,pinOk:false});
      if(b.action==="login"){ const u = String(b.username||"").toLowerCase(), m = DB.staff.find(x=>x.on && x.name.toLowerCase().split(" ")[0]===u);
        if(m) return ok({ok:true,token:m.pin,name:m.name,owner:false,boss:!!m.manager,tabs:m.tabs});
        return ok({ok:true,token:"demo",name:"Tyler",owner:true,boss:false,tabs:[]}); }
      if(b.action==="account") return ok({ok:true,username:"tyler",set:true,totp:!!DB.totp});
      if(b.action==="ownerSet") return ok({ok:true,token:"demo"});
      if(b.action==="totpStart") return ok({ok:true,secret:"JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP",uri:"otpauth://totp/tyler?secret=JBSWY3DPEHPK3PXP"});
      if(b.action==="totpConfirm"){ DB.totp = true; return ok({ok:true}); }
      if(b.action==="totpOff"){ DB.totp = false; return ok({ok:true}); }
      return ok({ok:true}); }
    if(url.startsWith("/api/staff")){ const S = DB.staff, ALL = ["schedule","food","sales","seasonal","hours","notify","layout","banners","drinks","nofind","top","requests","club","officeview"];
      const m = S.find(x=>x.on && x.pin===String(b.pin));
      if(b.action==="whoami") return ok(m ? {owner:false,name:m.name,tabs:m.manager ? ALL.filter(t=>t!=="staff") : m.tabs} : {owner:true,name:"Owner",tabs:ALL});
      if(m) return ok({error:"Your PIN doesn't have access to that. Ask the owner."},403);
      if(b.action==="add" && S.some(x=>(x.username||x.name.toLowerCase().split(" ")[0])===String(b.username).toLowerCase())) return ok({error:"That username is taken. Pick another."},400);
      if(b.action==="add") S.push({id:"s"+Date.now().toString(36),name:b.name,username:String(b.username).toLowerCase(),pin:String(b.password),tabs:b.tabs,on:true,color:b.color,manager:b.manager===true});
      if(b.action==="update"){ const x = S.find(y=>y.id===b.id); if(b.tabs) x.tabs = b.tabs; if(b.on!==undefined) x.on = b.on; if(b.newPassword!==undefined) x.pin = String(b.newPassword); if(b.username!==undefined) x.username = String(b.username).toLowerCase(); if(b.color) x.color = b.color; if(b.manager !== undefined) x.manager = !!b.manager; }
      if(b.action==="remove") DB.staff = S.filter(x=>x.id!==b.id);
      return ok({ok:true,members:DB.staff.map(x=>({...x,pin:undefined,username:x.username||x.name.toLowerCase().split(" ")[0],hasPassword:true})),activity:DB.activity}); }
    if(url.startsWith("/api/products")){ const R = DB.rules;
      if(b.action==="hide"){ R.hide[b.name] = true; delete R.move[b.name]; } if(b.action==="unhide") delete R.hide[b.name];
      if(b.action==="move") R.move[b.name] = b.section; if(b.action==="unmove") delete R.move[b.name];
      return ok({ok:true,hide:Object.keys(R.hide),move:R.move,sections:{cocktails:"Ready to Drink Cocktails",beer:"Beer",nonalc:"Non-Alcoholic",seltzer:"Hard Seltzers",thc:"THC",whiskey:"Whiskey & Bourbon",wine:"Wine",tequila:"Tequila",vodka:"Vodka",brandy:"Brandy",gin:"Gin",rum:"Rum",liqueur:"Liqueur",mixers:"Soda & Mixers"}}); }
    if(url.startsWith("/api/insights")){
      if(b.type==="seen"){ report.badges[b.tab]=0; return ok({ok:true,badges:report.badges,seen:report.seen}); }
      if(b.type==="badges") return ok({badges:report.badges,seen:report.seen});
      if(b.type==="remove"){ if(b.tab==="requests") report.requests = report.requests.filter(r=>!(r.at===b.at && r.item===b.item));
        else if(b.tab==="top") report.top = report.top.filter(r=>r.q!==b.q); else report.noResults = report.noResults.filter(r=>r.q!==b.q); return ok(report); }
      return ok(report); }
    if(url.startsWith("/api/bourbon-club")){
      const c = DB.club;
      if(b.action==="remove") c.members = c.members.filter(m=>m.email!==b.email);
      if(b.action==="sending") c.sending = !!b.on;
      if(b.action==="schedule"){ c.day = +b.day; c.time = b.time; }
      const DEF = {subject:"This Week's Allocated Bourbon at The Beer Depot",heading:"This Week's Allocated Bourbon",tagline:"Hard-to-Find Bottles. Once They're Gone, They're Gone.",top:"",info:"In stock as of Thursday 5 PM. First come, first served, in store only. No reservations.",bottom:""};
      if(b.action==="saveEmail") c.email = Object.assign({},DEF,b.content);
      if(b.action==="previewEmail"){ const x = Object.assign({},DEF,b.content), q = t=>String(t).replace(/</g,"&lt;").replace(/\n/g,"<br>");
        return ok({subject:x.subject,html:`<body style="margin:0;background:#F3EBE2;font-family:Arial"><div style="max-width:560px;margin:0 auto;padding:20px"><div style="background:#2B1B12;border-radius:14px;padding:22px;color:#E8D9CC"><h1 style="margin:0 0 6px;color:#F26B1D;font-size:28px">${q(x.heading)}</h1><p style="color:#fff;font-weight:bold">${q(x.tagline)}</p><p style="color:#fff">${q(x.top)}</p><ul style="color:#fff"><li>(Sample) Blanton's Single Barrel 750ml</li><li>(Sample) Weller Special Reserve 750ml</li></ul><p>${q(x.info)}</p><p style="color:#fff">${q(x.bottom)}</p></div></div></body>`}); }
      if(b.action==="test") return ok({ok:true,bottles:4});
      if(b.action==="extraList") return ok({bottles:["Blanton's Single Barrel 750ml","Eagle Rare 10 Year 750ml","Weller Special Reserve 750ml"],count:c.members.length,log:[],email:Object.assign({},DEF,c.email)});
      if(b.action==="extraFind") return ok({names:["Pappy Van Winkle 15 Year 750ml","Pappy Van Winkle 12 Year 750ml"]});
      if(b.action==="extraSend") return ok(b.to?{ok:true,test:true}:{ok:true,sent:c.members.length,bottles:(b.bottles||[]).length});
      return ok({day:c.day==null?4:c.day,time:c.time||"17:00",email:Object.assign({},DEF,c.email),defaults:DEF,sending:c.sending,count:c.members.length,members:c.members,last:{date:"2026-11-05",sent:2,bottles:4},ready:true}); }
    return realFetch(url,opt);
  };
  try{ localStorage.setItem("bd-pin","demo"); }catch(e){}
})();
""".replace("SAMPLE_ITEMS", json.dumps(json.loads((here / "sample-stock.json").read_text())["items"])) % json.dumps(photos)

import re
sched = (root / "netlify/functions/schedule.mjs").read_text()
sched = re.sub(r'^import .*$', '', sched, flags=re.M)
push_src = (root / "netlify/lib/push.mjs").read_text().replace("export ", "").replace("async function sendPush(", "async function sendPushReal(")
push_src += "\nconst sendPush = async (to, t, b) => { (window.__PUSHES = window.__PUSHES || []).push({ to, title: t, body: b }); return true; };\n"
sched = push_src + "\n" + sched
seedjson = (root / "netlify/lib/schedule-seed.json").read_text()
sched = sched.replace("export default async (req) =>", "const handler = async (req) =>").replace("export const config", "const _config").replace("export const DEFAULT_PRESETS", "const DEFAULT_PRESETS").replace("export function seeded", "function seeded").replace("export function clean", "function clean").replace("export function missingTimecards", "function missingTimecards").replace("export function sweepClocks", "function sweepClocks")
sched_demo = r"""
(function(){
  const SCH = {};
  const staffList = () => window.__DEMO_STAFF || [];
  const getStore = () => ({ async get(k){ if(k==="staff") return { members: staffList().map(s=>({id:s.id,name:s.name,on:s.on,color:s.color,manager:s.manager})) }; return SCH[k] ? JSON.parse(JSON.stringify(SCH[k])) : null; }, async setJSON(k,v){ SCH[k] = JSON.parse(JSON.stringify(v)); } });
  const pinUser = async (st, pin) => { const m = staffList().find(x => x.on && x.pin === String(pin)); return m ? { staff:true, id:m.id, name:m.name, boss:!!m.manager, tabs:m.manager ? ["schedule","food","sales","seasonal","hours","notify","layout","banners","drinks","nofind","top","requests","club","officeview"] : (m.tabs||[]) } : { owner:true, name:"Owner", tabs:[] }; };
  const checkPin = async (st, pin, area) => { if(area){ const w = await pinUser(st, pin); if(!w.owner && !w.tabs.includes(area)) return { error:"Your PIN doesn't have access to that. Ask the owner.", status:403 }; } return null; };
  const json = (b, s) => Response.json(b, { status: s || 200 });
  const randomBytes = n => ({ toString: () => Array.from(crypto.getRandomValues(new Uint8Array(n)), x => x.toString(16).padStart(2,"0")).join("") });
  const seed = __SEED__;
  const buildReport = () => ({ subject: "Hours to pay today", html: "", text: "", total: 0 }), backupNow = async () => today(), lastBackup = async () => today();
  const sendMail = async () => {}, SITE = "https://beerdepotpewaukee.com", storeInfo = async () => ({});
  __SCHED__
  // the real November schedule (from the paper calendar), with a few people linked to demo logins
  SCH.schedule = clean({ presets: null, shifts: JSON.parse(JSON.stringify(seed.shifts)), settings: { approval: true, ownerName: seed.ownerName, people: seed.people.map(p => ({ ...p })) } });   // demo only: sample November data (the real site now starts blank)
  const link = { "pe-jo":"s1", "pe-dave":"s2", "pe-scott":"s3", "pe-heather":"s4" };
  SCH.schedule.settings.people.forEach(p => { if(link[p.id]) p.staffId = link[p.id]; });
  SCH.schedule.settings.ownerName = "Ty";
  // demo timecards: extra past shifts for each person with different hours, some unpaid, some paid, a few with no timecard yet (so you can send them)
  (() => {
    const S = SCH.schedule, t = today(); S.cards = [];
    const plan = [   // who, days ago, scheduled start-end, card in-out ("" = no card yet), paid?
      ["pe-jo", 1, "09:00","17:00", "08:55","17:20", 0], ["pe-jo", 2, "12:00","20:00", "12:00","19:30", 0], ["pe-jo", 4, "16:30","21:00", "16:25","21:40", 1], ["pe-jo", 6, "08:30","16:00", "", "", 0],
      ["pe-dave", 1, "12:00","20:00", "12:10","20:00", 0], ["pe-dave", 3, "08:30","16:00", "08:30","16:45", 0], ["pe-dave", 5, "12:00","21:00", "11:55","21:15", 1],
      ["pe-scott", 2, "08:30","15:00", "08:20","15:05", 0], ["pe-scott", 3, "16:30","21:00", "16:30","22:10", 0], ["pe-scott", 6, "12:00","20:00", "12:00","20:00", 0],
      ["pe-heather", 1, "08:30","16:00", "", "", 0], ["pe-heather", 4, "12:00","20:00", "12:15","20:30", 0], ["pe-heather", 5, "16:30","21:00", "16:30","21:00", 1],
      ["owner", 2, "12:00","20:00", "11:45","20:15", 0], ["owner", 5, "08:30","16:00", "08:30","16:30", 1]];
    S.settings.pay = { "pe-heather": { mode: "ask", req: nextPayday() }, "pe-scott": { mode: "ask", req: "" }, "pe-dave": { mode: "weekly", req: "" } };   // Heather asked to be paid, Scott pays only when he asks
    let n = 0;
    for (let [who, ago, ss, ee, ci, co, paid] of plan) {
      const date = addDays(t, -ago); const list = (S.shifts[date] = S.shifts[date] || []);
      const mm = x => { const [h, m] = x.split(":").map(Number); return h * 60 + m; }, hm = v => String(Math.floor(((v % 1440) + 1440) % 1440 / 60)).padStart(2, "0") + ":" + String(((v % 60) + 60) % 60).padStart(2, "0");
      let sh = list.find(x => x.who === who);   // that person already works that day on the paper calendar: use that shift, with the same early/late differences
      if (sh) { if (ci) { const di = mm(ci) - mm(ss), dout = mm(co) - mm(ee); ci = hm(mm(sh.start) + di); co = hm(mm(sh.end) + dout); } }
      else { if (list.some(x => x.start < ee && ss < x.end && x.who === who)) continue; sh = { id: "demo" + (++n), who, start: ss, end: ee, note: "" }; list.push(sh); }
      if (S.cards.some(c => c.shiftId === sh.id)) continue;
      n++;
      if (ci) S.cards.push({ id: "dc" + n, date, who, name: "", shiftId: sh.id, in: ci, out: co, sent: new Date().toISOString(), paid: !!paid, paidAt: paid ? new Date(Date.now() - 86400000 * (paid ? 1 : 0)).toISOString() : "", by: who });
    }
  })();
  const prev = window.fetch.bind(window);
  window.fetch = async (url, opt) => String(url).startsWith("/api/schedule") ? handler(new Request("https://demo.local/api/schedule", { method:"POST", body:opt.body })) : prev(url, opt);
})();
""".replace("__SEED__", seedjson).replace("__SCHED__", sched)
html = src.replace('<script src="/menu.js"></script>', "<script>\n" + menu + "\n</script>\n<script>" + fake + "</script>\n<script>" + sched_demo + "</script>", 1)
html = html.replace('return "/api/site?img=" + encodeURIComponent(id);','return PH[id] || "";').replace('const imgSrc = id => "/api/site?img=" + encodeURIComponent(id);','const imgSrc = id => PH[id] || "";')
html = html.replace("/api/sales?photo=${encodeURIComponent(it.photo)}", "${DEMO_PH(it.photo)}").replace("/api/seasonal?photo=${encodeURIComponent(it.photo)}", "${DEMO_PH(it.photo)}").replace('"/api/food-stock?photo=" + encodeURIComponent(d.photo)', 'DEMO_PH(d.photo)')
html = html.replace("/img/logo-orange.png", logo).replace("/img/favicon-32.png","").replace("/img/favicon-64.png","").replace("/img/apple-touch-icon.png","")
html = html.replace("<title>Store Tools · The Beer Depot</title>", "<title>DEMO Store Tools · The Beer Depot</title>", 1)
html = html.replace("<h1>Store Tools</h1>", "<h1>Store Tools <small style=\"font:700 13px var(--body);background:#F26B1D;border-radius:999px;padding:3px 9px;vertical-align:middle\">DEMO</small></h1>", 1)
(root / "demo-store-tools.html").write_text(html)
print("demo-store-tools.html", len(html)//1024, "KB")
