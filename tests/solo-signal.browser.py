# Run with Python Playwright and a local Formwheel Hub checkout:
# FORMWHEEL_HUB_ROOT=../Formwheel python tests/solo-signal.browser.py
# FORMWHEEL_CHROMIUM can point to an installed Chromium executable.
# Network requests are intercepted; no production records are submitted.
import asyncio, pathlib, mimetypes, os
from playwright.async_api import async_playwright
from urllib.parse import urlparse
root=pathlib.Path(__file__).resolve().parents[1]
shared=pathlib.Path(os.environ['FORMWHEEL_HUB_ROOT']).resolve()
async def run(b,w,h,mode,theme):
 ctx=await b.new_context(viewport={'width':w,'height':h},has_touch=w<500,is_mobile=w<500)
 async def serve(route):
  u=urlparse(route.request.url)
  if u.hostname=='semicolonxss.github.io':
   if u.path.startswith('/Formwheel_Reflex/'):
    p=root/(u.path.removeprefix('/Formwheel_Reflex/') or 'index.html')
   elif u.path.startswith('/Formwheel/'):
    p=shared/u.path.removeprefix('/Formwheel/')
   else: return await route.abort()
   if p.is_file():
    return await route.fulfill(status=200,body=p.read_bytes(),content_type=mimetypes.guess_type(p)[0] or 'application/javascript')
  await route.abort()
 await ctx.route('**/*',serve)
 p=await ctx.new_page()
 url='https://semicolonxss.github.io/Formwheel_Reflex/'+('?fwTheme=level2-astral-bloom' if theme else '')
 await p.goto(url,wait_until='domcontentloaded')
 await p.wait_for_selector('#fw-signal-mode')
 if theme: await p.wait_for_function('document.body.dataset.fwGlobalTheme==="level2-astral-bloom"')
 # dismiss shared tutorial (only local test)
 skip=p.locator('#fw-tutorial button').filter(has_text='건너뛰기')
 if await skip.count() and await skip.is_visible(): await skip.click()
 assert await p.locator('[data-reflex-rounds="3"]').get_attribute('aria-pressed')=='true'
 assert await p.locator('[data-reflex-rounds="3"]').evaluate("(e)=>getComputedStyle(e).backgroundColor")=='rgb(25, 23, 15)'
 for n in [5,10,3]:
  await p.locator(f'[data-reflex-rounds="{n}"]').click()
  assert await p.locator(f'[data-reflex-rounds="{n}"]').get_attribute('aria-pressed')=='true'
  assert await p.locator('[data-reflex-rounds][aria-pressed=true]').count()==1
 await p.locator('[data-reflex-rounds="10"]').click()
 await p.reload(wait_until='domcontentloaded')
 assert await p.locator('[data-reflex-rounds="10"]').get_attribute('aria-pressed')=='true'
 await p.locator('[data-reflex-rounds="3"]').click()
 await p.locator('#fw-signal-mode').select_option(mode)
 await p.locator('#startBtn').click()
 assert await p.locator('#roundText').inner_text()=='ROUND 1 / 3'
 for i in range(3):
  await p.wait_for_selector('#stage.ready')
  assert await p.locator('#stage').evaluate("(e)=>getComputedStyle(e).backgroundColor")=='rgb(255, 242, 38)'
  await p.wait_for_selector('#stage.go',timeout=8000)
  assert await p.locator('#stage').evaluate("(e)=>getComputedStyle(e).backgroundColor")=='rgb(9, 10, 13)'
  assert await p.locator('#stageSub').evaluate("(e)=>getComputedStyle(e).color")=='rgb(255, 255, 255)'
  if mode!='color': assert await p.locator('#stage').get_attribute('data-signal-icon')=='▶'
  await p.locator('#stage').click()
 await p.wait_for_selector('#result',timeout=6000)
 assert '3회 도전' in await p.locator('#roundStat').inner_text()
 print('PASS',w,h,mode,theme,await p.locator('#roundStat').inner_text(),flush=True)
 await ctx.close()
async def main():
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ.get('FORMWHEEL_CHROMIUM'),args=['--no-sandbox','--disable-dev-shm-usage'])
  await asyncio.gather(*(run(b,*x) for x in [(320,700,'shape',False),(390,844,'combined',True),(1280,720,'color',False),(1538,812,'color',True)]))
  await b.close()
asyncio.run(main())
