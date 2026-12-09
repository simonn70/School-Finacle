"""Local HTTP smoke checks. Never prints passwords, cookies, or response bodies."""
from pathlib import Path
from html.parser import HTMLParser
from http.cookiejar import CookieJar, DefaultCookiePolicy
from urllib.request import build_opener, HTTPCookieProcessor, Request
from urllib.parse import urlencode, urlparse, parse_qs
from urllib.error import HTTPError
import re
import csv
import io
from decimal import Decimal
import os
import uuid
from datetime import datetime, timezone

BASE = os.environ.get("SMOKE_BASE_URL", "http://127.0.0.1:3000")

class Forms(HTMLParser):
    def __init__(self):
        super().__init__()
        self.forms = []
        self.current = None
        self.select_name = None
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "form":
            self.current = {"fields": {}, "names": set()}
            self.forms.append(self.current)
        if tag == "select": self.select_name = attrs.get("name")
        if tag == "option" and self.select_name and self.current is not None:
            if "selected" in attrs or self.select_name not in self.current["fields"]:
                self.current["fields"][self.select_name] = attrs.get("value", "")
        if tag in ("input", "select", "textarea") and self.current is not None and attrs.get("name"):
            self.current["names"].add(attrs["name"])
            if tag == 'input' and (attrs.get('type') not in ('radio', 'checkbox') or 'checked' in attrs):
                self.current['fields'][attrs['name']] = attrs.get('value', '')
    def handle_endtag(self, tag):
        if tag == "form": self.current = None
        if tag == "select": self.select_name = None

env = {}
for line in (Path(".env.local").read_text().splitlines() if Path(".env.local").exists() else []):
    if "=" in line and not line.startswith("#"):
        key, value = line.split("=", 1)
        env[key] = value.strip('"')

class LocalhostCookiePolicy(DefaultCookiePolicy):
    # Exercise production Secure cookies over the local test server's HTTP connection.
    def return_ok_secure(self, cookie, request):
        if request.host.split(":")[0] in ("127.0.0.1", "localhost"):
            return True
        return super().return_ok_secure(cookie, request)

opener = build_opener(HTTPCookieProcessor(CookieJar(policy=LocalhostCookiePolicy())))
def post_form(route, fields):
    boundary = 'schoolledger-' + uuid.uuid4().hex
    parts = []
    for name, value in fields.items():
        parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n')
    data = (''.join(parts) + f'--{boundary}--\r\n').encode()
    return opener.open(Request(BASE + route, data=data, headers={'Origin':BASE,'Content-Type':'multipart/form-data; boundary=' + boundary}), timeout=60)
response = opener.open(BASE + "/", timeout=60)
assert response.url.endswith("/login"), "Private page did not redirect to login"
try:
    opener.open(BASE + "/api/reports", timeout=60)
    raise AssertionError("Anonymous export was allowed")
except HTTPError as error:
    assert error.code == 401
print("PASS anonymous dashboard redirects and exports reject access")

parser = Forms()
parser.feed(response.read().decode())
login_form = next(form for form in parser.forms if "email" in form["names"])
payload = {**login_form["fields"], "email": os.environ.get("ADMIN_EMAIL", env.get("ADMIN_EMAIL", "")), "password": os.environ.get("ADMIN_PASSWORD", env.get("ADMIN_PASSWORD", ""))}
response = post_form('/login', payload)
dashboard = response.read().decode()
if response.url.endswith('/login'):
    error = next((message for message in ["Incorrect email or password.", "Enter your email and password.", "Too many sign-in attempts. Please try again in 15 minutes."] if message in dashboard), "No recognized form error")
    print("Login form field names:", sorted(payload.keys()))
    raise AssertionError("Sign-in failed: " + error)
assert "This term’s fees" in dashboard and "Still owed" in dashboard and "Needs attention" in dashboard
print("PASS server-action login and authenticated dashboard")

for route, expected in [('/students','Student records'),('/guardians','Guardian directory'),('/academics','Academic periods'),('/billing','Class fee schedules'),('/payments','Payment register'),('/payments/new','Post payment'),('/reports','Selected-period arrears aging'),('/arrears','Outstanding fees'),('/audit','Recent activity'),('/settings','Staff accounts'),('/students/new','Primary guardian')]:
    response = opener.open(BASE + route, timeout=60)
    assert response.status == 200 and expected in response.read().decode(), f"Failed {route}"
    print(f"PASS {route}")

response = opener.open(BASE + '/payments?q=RCT-000001', timeout=60)
assert len(re.findall(r'href="/payments/[0-9a-f-]{36}(?:\?[^"]*)?"', response.read().decode())) == 1
response = opener.open(BASE + '/payments?q=NO-SUCH-RECEIPT', timeout=60)
assert 'No payments match this period and search.' in response.read().decode()
response = opener.open(BASE + '/guardians?q=%5B', timeout=60)
assert 'No guardians found' in response.read().decode()
print("PASS receipt search and literal guardian search")

response = opener.open(BASE + '/students', timeout=60)
student_html = response.read().decode()
student_id = re.search(r'href="/students/([0-9a-f-]{36})(?:\?[^"]*)?"', student_html)
assert student_id
response = opener.open(BASE + '/students/' + student_id.group(1), timeout=60)
assert "Fee statement" in response.read().decode()
print("PASS student statement detail")
for view, label in [('overview', 'Student overview'), ('statement', 'Student statement'), ('payments', 'Student payments'), ('details', 'Student details and enrollment')]:
    response = opener.open(BASE + '/students/' + student_id.group(1) + '?view=' + view, timeout=60)
    profile_html = response.read().decode()
    visible_section = re.search(r'<section[^>]*aria-label="' + label + r'"[^>]*>', profile_html)
    assert visible_section and 'hidden' not in visible_section.group(0), f'Wrong student section for {view}'
print('PASS student section navigation')

response = opener.open(BASE + '/payments', timeout=60)
payment_id = re.search(r'href="/payments/([0-9a-f-]{36})(?:\?[^"]*)?"', response.read().decode())
assert payment_id
response = opener.open(BASE + '/payments/' + payment_id.group(1), timeout=60)
assert 'Payment receipt' in response.read().decode()
print("PASS receipt detail")
receipt_html = opener.open(BASE + '/payments/' + payment_id.group(1), timeout=60).read().decode()
assert 'Review payment reversal' in receipt_html and 'Confirm payment reversal' in receipt_html
parser = Forms()
parser.feed(receipt_html)
reversal_form = next(form for form in parser.forms if 'paymentId' in form['names'])
response = post_form('/payments/' + payment_id.group(1), {**reversal_form['fields'], 'reason': 'Test missing confirmation'})
assert 'Review and confirm the payment reversal before continuing.' in response.read().decode()
print('PASS reversal rejects requests without explicit confirmation')

response = opener.open(BASE + '/api/reports', timeout=60)
assert 'text/csv' in response.headers['Content-Type']
csv_body = response.read().decode('utf-8-sig')
assert 'Admission number' in csv_body
if os.environ.get('SMOKE_VERIFY_DEMO_TOTALS') == 'true':
    rows = list(csv.DictReader(io.StringIO(csv_body)))
    assert len(rows) == 24
    assert sum(Decimal(row['Period net billed (GHS)']) for row in rows) == Decimal('62400')
    assert sum(Decimal(row['Paid toward fees']) for row in rows) == Decimal('39440')
    assert sum(Decimal(row['Total outstanding through selected period']) for row in rows) == Decimal('22960')
    assert sum(Decimal(row['Available credit']) for row in rows) == Decimal('800')
    print('PASS report balances match expected demo bills, allocations, outstanding and credit')
print("PASS authenticated CSV export")
if os.environ.get('SMOKE_PREVIOUS_PERIOD'):
    dashboard_html = opener.open(BASE + '/', timeout=60).read().decode()
    parser = Forms()
    parser.feed(dashboard_html)
    period_form = next(form for form in parser.forms if 'workspacePeriod' in form['names'])
    current_period = period_form['fields']['workspacePeriod']
    previous = os.environ['SMOKE_PREVIOUS_PERIOD']
    response = post_form('/', {**period_form['fields'], 'workspacePeriod': previous, 'returnTo': '/students?page=9'})
    assert 'period=' + previous in response.url and 'page=9' not in response.url
    assert 'Previous Term' in response.read().decode()
    report_html = opener.open(BASE + '/reports', timeout=60).read().decode()
    assert 'Previous Term' in report_html
    assert 'href="/billing?period=' + previous + '"' in report_html
    previous_rows = list(csv.DictReader(io.StringIO(opener.open(BASE + '/api/reports', timeout=60).read().decode('utf-8-sig'))))
    assert sum(Decimal(row['Period net billed (GHS)']) for row in previous_rows) == 0
    parser = Forms()
    parser.feed(report_html)
    period_form = next(form for form in parser.forms if 'workspacePeriod' in form['names'])
    post_form('/reports', {**period_form['fields'], 'workspacePeriod': current_period, 'returnTo': '/'})
    print('PASS academic-period selection persists across pages, exports and navigation links')

# Exercise the real setup-to-payment journey in the disposable smoke database.
def form_for(html, *names):
    parser = Forms()
    parser.feed(html)
    return next(form for form in parser.forms if set(names).issubset(form['names']))

def get_html(route):
    return opener.open(BASE + route, timeout=60).read().decode()

suffix = uuid.uuid4().hex[:8]
year = datetime.now(timezone.utc).year
period_name = 'Journey Term ' + suffix
route = '/academics?task=period'
form = form_for(get_html(route), 'academicYear', 'startsOn')
response = post_form(route, {**form['fields'], 'name':period_name, 'academicYear':str(year), 'startsOn':f'{year}-01-01', 'endsOn':f'{year}-12-31'})
journey_period = parse_qs(urlparse(response.url).query)['period'][0]
assert 'selected' in response.read().decode()
assert period_name in get_html('/students')
print('PASS new academic period becomes the selected workspace context')

class_name = 'Journey Class ' + suffix
route = '/academics?task=class'
form = form_for(get_html(route), 'classId', 'teacherId', 'name')
response = post_form(route, {**form['fields'], 'name':class_name, 'teacherId':'', 'classId':'', 'periodId':journey_period})
class_html = response.read().decode()
class_id = parse_qs(urlparse(response.url).query)['id'][0]
assert class_name + ' saved' in class_html
assert '/students/new?class=' + class_id in class_html
route = '/academics?task=class&id=' + class_id
form = form_for(get_html(route), 'classId', 'teacherId', 'name')
assert form['fields']['name'] == class_name
assert form['fields']['teacherId'] == ''
print('PASS class creation leads to enrollment and class editing preserves its saved name')

route = '/academics?task=teacher'
form = form_for(get_html(route), 'teacherId', 'phone', 'name')
response = post_form(route, {**form['fields'], 'name':'Journey Teacher ' + suffix, 'email':'', 'phone':'0240000011'})
teacher_id = parse_qs(urlparse(response.url).query)['id'][0]
route = '/academics?task=class&id=' + class_id
form = form_for(get_html(route), 'classId', 'teacherId', 'name')
response = post_form(route, {**form['fields'], 'teacherId':teacher_id})
assert class_name + ' saved' in response.read().decode()
assert form_for(get_html(route), 'classId', 'teacherId', 'name')['fields']['name'] == class_name
print('PASS teacher assignment updates the selected class without requiring name re-entry')

route = '/students/new?class=' + class_id
form = form_for(get_html(route), 'firstName', 'guardianName', 'classId')
assert form['fields']['classId'] == class_id and form['fields']['periodId'] == journey_period
assert re.fullmatch(r'ADM-[0-9]{4,}', form['fields']['admissionNumber'])
admission_preview = form['fields']['admissionNumber']
response = post_form(route, {**form['fields'], 'firstName':'Journey', 'lastName':'Learner', 'dateOfBirth':'', 'gender':'NOT_SPECIFIED', 'address':'', 'guardianId':'', 'guardianName':'Journey Parent', 'guardianPhone':'0240000022', 'guardianEmail':'', 'relationship':'Parent'})
student_response = response.read().decode()
journey_student = re.search(r'/students/([0-9a-f-]{36})', response.url).group(1)
assert 'Student registered' in student_response and 'No fees have been issued automatically.' in student_response
assert admission_preview in student_response
assert form_for(get_html('/students/new?class=' + class_id), 'firstName', 'classId')['fields']['admissionNumber'] != admission_preview
print('PASS student registration carries class and term context into its saved-result next steps')

route = '/billing?task=schedule&class=' + class_id
form = form_for(get_html(route), 'classId', 'amount', 'dueOn')
assert form['fields']['classId'] == class_id and form['fields']['periodId'] == journey_period
response = post_form(route, {**form['fields'], 'name':'Journey Tuition ' + suffix, 'amount':'250', 'dueOn':f'{year}-01-01'})
schedule_id = parse_qs(urlparse(response.url).query)['schedule'][0]
assert 'Fee schedule saved' in response.read().decode()
before_billing = get_html('/')
assert 'Scheduled fees have not been issued to 1 eligible student' in re.sub(r'<!--.*?-->', '', before_billing)
billing_route = '/billing?schedule=' + schedule_id
form = form_for(get_html(billing_route), 'scheduleId')
assert form['fields']['scheduleId'] == schedule_id
response = post_form(billing_route, {**form['fields'], 'confirmAction':'confirmed'})
assert 'Issued charges to 1 student' in response.read().decode()
assert 'Scheduled fees have not been issued' not in get_html('/')
print('PASS saving a schedule does not issue charges; explicit billing clears the attention item')

route = '/payments/new?student=' + journey_student
form = form_for(get_html(route), 'studentId', 'idempotencyKey')
assert form['fields']['studentId'] == journey_student
response = post_form(route, {**form['fields'], 'amount':'100', 'paidOn':datetime.now(timezone.utc).date().isoformat(), 'method':'CASH', 'reference':'', 'periodId':journey_period})
assert 'Payment recorded' in response.read().decode()
updated_overview = get_html('/')
assert re.search(r'<span>Fees billed</span><strong>[^<]*250\.00', updated_overview)
assert re.search(r'<span>Paid toward these fees</span><strong>[^<]*100\.00', updated_overview)
assert re.search(r'<span>Still owed</span><strong>[^<]*150\.00', updated_overview)
activity = get_html('/audit')
assert 'Payment recorded' in activity and 'Journey Learner' in activity and 'Journey Class' in activity
assert 'Collection trend' in get_html('/reports') and 'Collection trend' not in updated_overview
print('PASS payment receipt, term equation, priority accounts, reports and readable activity agree')

# Start a new cycle with outstanding fees and enroll the same identity.
route = '/academics?task=period'
form = form_for(get_html(route), 'academicYear', 'startsOn')
response = post_form(route, {**form['fields'], 'name':'Next Cycle ' + suffix, 'academicYear':str(year + 1), 'startsOn':f'{year + 1}-01-01', 'endsOn':f'{year + 1}-12-31'})
next_period = parse_qs(urlparse(response.url).query)['period'][0]
response.read()
route = '/students/enroll?' + urlencode({'period': next_period, 'sourcePeriod': journey_period, 'sourceClass': class_id, 'class': class_id})
enrollment_html = get_html(route)
assert 'Journey Learner' in enrollment_html and admission_preview in enrollment_html
form = form_for(enrollment_html, 'sourcePeriodId', 'sourceClassId', 'classId')
response = post_form(route, {**form['fields'], 'studentIds': journey_student})
assert '1 student enrolled' in response.read().decode()
next_rows = list(csv.DictReader(io.StringIO(get_html('/api/reports?period=' + next_period).lstrip('\ufeff'))))
learner = next(row for row in next_rows if row['Admission number'] == admission_preview)
assert learner['Class'] == class_name
assert Decimal(learner['Period net billed (GHS)']) == 0
assert Decimal(learner['Earlier periods outstanding']) == 150
assert Decimal(learner['Total outstanding through selected period']) == 150
# Replaying the same request cannot duplicate enrollment or debt.
response = post_form(route, {**form['fields'], 'studentIds': journey_student})
assert '0 students enrolled. 1 already enrolled and skipped.' in response.read().decode()
statement = get_html('/students/' + journey_student + '?view=statement&period=' + next_period)
assert 'Balances by academic period' in statement and period_name in statement
assert 'Journey Learner' in re.sub(r'<!--.*?-->', '', get_html('/arrears?period=' + next_period))
print('PASS existing-student cycle enrollment preserves identity, prior debt, statements and export without rebilling')

response = opener.open(BASE + '/payments/new', timeout=60)
parser = Forms()
parser.feed(response.read().decode())
stale_payment_form = next(form for form in parser.forms if 'studentId' in form['names'])
response = opener.open(BASE + '/students', timeout=60)
parser = Forms()
parser.feed(response.read().decode())
logout_form = next(form for form in parser.forms if any(key.startswith('$ACTION_ID_') for key in form['fields']))
response = post_form('/students', logout_form['fields'])
assert response.url.endswith('/login')
print('PASS logout and session revocation')
response = post_form('/payments/new', stale_payment_form['fields'])
assert response.url.endswith('/login')
print('PASS financial server action rejects a signed-out session')
