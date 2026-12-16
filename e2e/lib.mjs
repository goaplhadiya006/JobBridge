import { chromium } from "@playwright/test"; import puppeteer from "puppeteer-core";
export const BASE="http://127.0.0.1:5173", API="http://127.0.0.1:5000/api", PW="Demo@123";
export const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export async function launch(viewport={width:1280,height:900}){
  // Use the Windows browser installed by this project's Playwright version.
  // @sparticuz/chromium packages a Linux binary and cannot launch on Windows.
  const browser=await puppeteer.launch({executablePath:chromium.executablePath(),headless:true,defaultViewport:viewport,args:process.platform==="linux"?["--no-sandbox"]:[]});
  const p=await browser.newPage(); await p.setRequestInterception(true);
  p.on("request",r=>{ const u=r.url(); if(u.startsWith("http")&&!/127\.0\.0\.1|localhost/.test(u)) r.abort(); else r.continue(); }); // sandbox has no internet: skip web fonts
  const issues=[]; let step=""; const setStep=s=>{step=s};
  p.on("response",r=>{ if(r.status()>=400&&r.url().includes(":5000")) issues.push(`[${step}] HTTP ${r.status()} ${r.request().method()} ${r.url().replace("http://127.0.0.1:5000","")}`); });
  p.on("pageerror",e=>issues.push(`[${step}] pageerror ${e}`)); p.on("dialog",d=>d.accept());
  return {browser,p,issues,setStep};
}
export const api=async(path,opt={},token)=>{ const r=await fetch(API+path,{...opt,headers:{"content-type":"application/json",...(token?{authorization:"Bearer "+token}:{})}}); let j={}; try{ j=await r.json(); }catch{} return {status:r.status,...j}; };
export const tokenFor=async(e,pw=PW)=>(await api("/auth/login",{method:"POST",body:JSON.stringify({email:e,password:pw})})).token;
export function helpers(p){
  const text=()=>p.evaluate(()=>document.body.innerText);
  const reset=async()=>{ await p.goto(BASE+"/",{waitUntil:"domcontentloaded"}); await p.evaluate(()=>{localStorage.clear();sessionStorage.clear();}); };
  const uiLogin=async(email,pw=PW)=>{ await reset(); await p.goto(BASE+"/login",{waitUntil:"networkidle0"}); await p.type("#email",email); await p.type("#password",pw); await Promise.all([p.waitForNavigation({waitUntil:"networkidle0"}).catch(()=>{}),p.click("form button.btn-primary")]); await sleep(900); return p.url(); };
  const setVal=async(sel,v)=>{ await p.focus(sel); await p.keyboard.down("Control"); await p.keyboard.press("KeyA"); await p.keyboard.up("Control"); await p.keyboard.press("Backspace"); await p.type(sel,v); };
  const clickText=async(sel,re)=>{ const h=await p.evaluateHandle((sel,src)=>[...document.querySelectorAll(sel)].find(e=>new RegExp(src,"i").test((e.innerText||"")+" "+(e.getAttribute("aria-label")||""))),sel,re); const el=h.asElement(); if(!el) return false; await el.click(); return true; };
  const clickInRow=async(txt,re)=>{ const h=await p.evaluateHandle((t,src)=>{ const rows=[...document.querySelectorAll("tr,li,article")].filter(r=>r.innerText.includes(t)); const row=rows[rows.length-1]; return row&&[...row.querySelectorAll("button")].find(b=>new RegExp(src,"i").test((b.innerText||"")+" "+(b.getAttribute("aria-label")||""))); },txt,re); const el=h.asElement(); if(!el) return false; await el.click(); return true; };
  const confirm=async()=>p.evaluate(()=>{ const d=document.querySelector("dialog[open]"); const b=d&&[...d.querySelectorAll("button")].reverse().find(x=>!/cancel/i.test(x.innerText)&&!x.disabled); if(b){ b.click(); return true; } return false; });
  const pickOpt=async(sel,i=1)=>{ const v=await p.$eval(sel,(s,i)=>[...s.options].filter(o=>o.value)[i-1]?.value,i); await p.select(sel,v); return v; };
  return {text,reset,uiLogin,setVal,clickText,clickInRow,confirm,pickOpt};
}
let fails=0; export const ok=(c,m)=>{ if(!c) fails++; console.log(c?"PASS":"FAIL","-",m); }; export const failCount=()=>fails;
