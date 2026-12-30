"""Run from the repo root with Playwright and Chromium installed.
Uses only locally hosted assets, with synthetic config and test API responses.
"""
import json, os, threading, functools, http.server, pathlib
from playwright.sync_api import sync_playwright, expect
root=pathlib.Path(__file__).resolve().parents[1]
class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=root))
threading.Thread(target=srv.serve_forever,daemon=True).start()
origin='http://127.0.0.1:'+str(srv.server_port)
errors=[];joins=[];requests=[]
def api(r):
    x=r.request.post_data_json if r.request.method=='POST' else {}
    if not x:
        return r.fulfill(json={'siteKey':'test','notice':'Sample notice','version':'test','ok':True,'contact':'desk@example.com','open':True})
    if x.get('op')=='begin':
        joins.append(x['data'])
        return r.fulfill(json={'ok':True})
    return r.fulfill(status=400,json={'ok':False,'error':'Please sign in to your client account.'})
def setup(page):
    page.set_default_timeout(4000)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda r:requests.append(r.url))
    page.add_init_script("window.turnstile={render(){return 'demo'},getResponse(){return 'mock'},reset(){}}")
    page.context.grant_permissions(['geolocation'],origin=origin)
    page.context.set_geolocation({'latitude':21.17,'longitude':72.83,'accuracy':12})
    page.route('https://www.openstreetmap.org/**',lambda r:r.fulfill(body='Map test double'))
    page.route('**/api/desk/v1',api)
    page.goto(origin+'/desk/index.html')
    page.locator('#joinTab').wait_for()
    if page.viewport_size['width']==1400:proof(page,'signin')
    page.locator('#joinTab').click()
def proof(page,label):
    if os.environ.get('PREVIEW'):
        page.screenshot(path=os.environ['PREVIEW']+'/'+label+'.png',full_page=True)
def cases(page):
    def field(n):return page.locator('#begin [name="'+n+'"]')
    country,pin,state,city,phone=[field(k) for k in ('country','postal','state','city','phone')]
    dial=page.locator('#dialRegion')
    def check(code,region,town):
        pin.fill(code)
        expect(state).to_have_value(region)
        expect(city).to_have_value(town)
    expect(dial).to_have_value('IN');expect(country).to_have_value('IN')
    assert state.locator('option').count()==38
    state.select_option('Gujarat')
    page.locator('#cityToggle').click()
    choices=page.locator('#cityChoices')
    while choices.locator('[role=option]').count() < int(choices.locator('[role=option]').first.get_attribute('aria-setsize')):
        before=choices.locator('[role=option]').count()
        choices.evaluate('x=>x.scrollTop=x.scrollHeight')
        page.wait_for_function("n=>document.querySelector('#cityChoices').childElementCount>n",arg=before)
    expect(page.get_by_role('option',name='Surat',exact=True)).to_have_count(1)
    city.press('Escape')
    print('PASS complete scrollable city list')
    check('395010','Gujarat','Surat')
    proof(page,'signup')
    page.locator('#cityToggle').click()
    expect(page.get_by_role('option',name='Surat',exact=True)).to_be_visible()
    city.fill('ahmed')
    city.press('ArrowDown');city.press('Enter')
    expect(city).to_have_value('Ahmedabad')
    check('110001','Delhi','New Delhi')
    check('400001','Maharashtra','Mumbai')
    check('560001','Karnataka','Bengaluru')
    check('380001','Gujarat','Ahmedabad')
    pin.fill('999999')
    expect(state).to_have_value('');expect(city).to_have_value('')
    expect(page.locator('#postalHint')).to_contain_text('No match')
    state.select_option('Gujarat')
    city.fill('Sura')
    page.get_by_role('option',name='Surat',exact=True).click()
    expect(city).to_have_value('Surat')
    state.select_option('Maharashtra')
    expect(city).to_have_value('')
    print('PASS PIN lookup, replacement, no stale data, city filtering, keyboard and mouse')
    check('M5V 3A8','Ontario','Toronto')
    expect(country).to_have_value('CA')
    check('SW1A 1AA','England','London')
    check('395 010','Gujarat','Surat')
    for cc,z,r,t in [('US','02108','Massachusetts','Boston'),('US','90210','California','Beverly Hills'),('GB','EC1A 1BB','England','London'),('AU','2000','New South Wales','Sydney'),('JP','100-0001','Tokyo','Tokyo'),('CA','K1A 0B1','Ontario','Ottawa'),('DE','10115','Berlin','Berlin'),('SG','018956','Singapore','Singapore')]:
        if country.input_value()!=cc:
            country.select_option(cc)
            expect(pin).to_have_value('')
        check(z,r,t)
    print('PASS international lookups, leading zeros and prefixes')
    country.select_option('AE')
    expect(dial).to_have_value('AE')
    page.locator('#noPostal').check()
    expect(pin).to_be_disabled()
    state.select_option('*')
    expect(page.locator('#typedRegion')).to_be_visible()
    page.locator('#useList').click()
    state.select_option('Dubai')
    dial.select_option('GB')
    phone.fill('07700 900123')
    expect(page.locator('#phoneHint')).to_contain_text('+447700900123')
    country.select_option('IN')
    expect(dial).to_have_value('GB')
    expect(pin).to_be_enabled()
    dial.select_option('IN')
    for raw in ['9998880000','09998880000','919998880000','+91 99988 80000','00919998880000']:
        phone.fill(raw)
        expect(page.locator('#phoneHint')).to_contain_text('+919998880000')
    phone.fill('98765')
    assert not phone.evaluate('e=>e.checkValidity()')
    phone.fill('+44 7700 900123')
    assert not phone.evaluate('e=>e.checkValidity()')
    phone.fill('9123456789')
    expect(page.locator('#phoneHint')).to_contain_text('+919123456789')
    print('PASS phone formatting, pasted codes, independent phone and address countries')
    check('395010','Gujarat','Surat')
    for k,v in dict(email='trial@example.com',name='Example Account',company='Individual',phone='9998880000',address='Example Street',password='A fictional long passphrase',confirmPassword='A fictional long passphrase').items():
        field(k).fill(v)
    field('consent').check()
    assert not page.locator('input[name=lat],input[name=lng]').count()
    page.locator('#submitGate').click()
    expect(page.locator('#geoState')).to_contain_text('Use my location')
    assert not joins
    page.locator('#geo').click()
    expect(page.locator('#mapBox')).to_be_visible()
    assert '21.170000%2C72.830000' in page.locator('#mapBox iframe').get_attribute('src')
    for sample,key in [('9988','mobile number'),('acco','name'),('rIaL','email address'),('TReE','street address'),('3950','postal code')]:
        field('password').fill('Random decent '+sample+' test')
        expect(page.locator('#passwordHint')).to_contain_text(key)
    field('password').fill('A fictional long passphrase')
    field('password').press('Control+v')
    expect(page.locator('#passwordHint')).to_contain_text('Pasting')
    assert field('password').evaluate('i=>!i.dispatchEvent(new Event("drop",{bubbles:true,cancelable:true}))')
    eye=page.locator('.eye').first
    eye.click()
    expect(field('password')).to_have_attribute('type','text')
    expect(field('confirmPassword')).to_have_attribute('type','password')
    page.evaluate("window.dispatchEvent(new Event('blur'))")
    expect(field('password')).to_have_attribute('type','password')
    assert not joins
    print('PASS mandatory pin, automatic map, personal password rules, clipboard, eye masking')
    proof(page,'pin')
    pin.fill('39501')
    page.locator('#submitGate').click()
    assert not joins
    check('395010','Gujarat','Surat')
    page.locator('#submitGate').click()
    expect(page.locator('#account h2')).to_have_text('Check your email')
    assert len(joins)==1
    data=joins[0]
    assert data['location']=='Device' and data['accuracy']==12 and data['mode']=='join' and data['consent'] and data['version']=='test'
    assert [data[k] for k in ('phone','country','state','city','postal','address')]==['919998880000','India','Gujarat','Surat','395010','Example Street']
    if os.getenv('TEST_CAPTURE'):
        pathlib.Path(os.environ['TEST_CAPTURE']).write_text(json.dumps(data))
    print('PASS signup payload and email verification screen with simulated API')
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.getenv('CHROMIUM'),args=['--no-sandbox'])
    page=b.new_page(viewport={'width':1400,'height':1000})
    setup(page)
    cases(page)
    page.close()
    for width in [320,390,768,820,1200]:
        m=b.new_page(viewport={'width':width,'height':850},is_mobile=True,has_touch=True)
        setup(m)
        m.locator('#begin [name=postal]').fill('395010')
        expect(m.locator('#addressCity')).to_have_value('Surat')
        if width==390:proof(m,'mobile')
        m.locator('#cityToggle').tap()
        m.get_by_role('option',name='Surat',exact=True).tap()
        expect(m.locator('#addressCity')).to_have_value('Surat')
        assert m.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert m.evaluate('Array.from(document.querySelectorAll("#begin input, #begin select")).every(x=>x.getBoundingClientRect().right<=innerWidth)')
        m.locator('#loginTab').click()
        expect(m.locator('#begin [name=postal]')).to_have_count(0)
        m.locator('#joinTab').click()
        expect(m.locator('#addressCity')).to_have_value('')
        m.close()
    print('PASS responsive layout, touch, login and re-opening registration')
    m=b.new_page()
    m.route('**/places/in.json*',lambda route:route.abort())
    setup(m)
    m.locator('[name=postal]').fill('395010')
    expect(m.locator('#postalHint')).to_contain_text('unavailable')
    m.locator('#begin [name=state]').select_option('Gujarat')
    m.locator('#addressCity').fill('Surat')
    expect(m.locator('#addressCity')).to_have_value('Surat')
    m.close()
    m=b.new_page()
    delayed=[]
    def hold_request(route):
        delayed.append(route)
    m.route('**/places/in.json*',hold_request)
    setup(m)
    m.locator('[name=postal]').fill('395010')
    expect(m.locator('#postalHint')).to_contain_text('Looking up')
    m.locator('#begin [name=state]').select_option('Gujarat')
    m.locator('#addressCity').fill('My town')
    delayed.pop().continue_()
    expect(m.locator('#cityToggle')).to_be_enabled()
    expect(m.locator('#addressCity')).to_have_value('My town')
    m.locator('#begin [name=country]').select_option('GB')
    with m.expect_request('**/places/in.json*'):
        m.locator('#begin [name=country]').select_option('IN')
    m.locator('[name=postal]').fill('395010')
    expect(m.locator('#postalHint')).to_contain_text('Looking up')
    assert len(delayed)==1
    with m.expect_event('requestfailed',predicate=lambda r:'/places/in.json' in r.url):
        m.locator('#begin [name=country]').select_option('US')
    delayed.pop().abort()  # Release the Playwright route after the browser cancelled its request.
    m.locator('[name=postal]').fill('10001')
    expect(m.locator('#addressCity')).to_have_value('New York')
    expect(m.locator('#begin [name=state]')).to_have_value('New York')
    expect(m.locator('#addressCity')).to_have_value('New York')
    expect(m.locator('#begin [name=country]')).to_have_value('US')
    print('PASS slow lookup preserves manual correction and switching countries discards stale requests')
    assert not errors,errors
    assert all((u.startswith(origin+'/') or u.startswith('https://www.openstreetmap.org/export/embed.html?')) and '395010' not in u for u in requests)
    print('PASS offline fallback and no external address requests')
    b.close()
srv.shutdown()
