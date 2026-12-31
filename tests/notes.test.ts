import { describe, expect, it } from 'vitest';
import { extractFromDocument, formatPay, payFromText } from '@/lib/extract';

const page = (body: string, ld?: object) =>
  new DOMParser().parseFromString(
    `<html><head><title>Job</title>${
      ld ? `<script type="application/ld+json">${JSON.stringify(ld)}</script>` : ''
    }</head><body>${body}</body></html>`,
    'text/html',
  );

describe('payFromText', () => {
  it.each([
    ['Pay: $24.00 - $28.00 per hour.', '$24–$28/hour'],
    ['$25/hr - $30/hr', '$25–$30/hour'],
    ['Salary range $95,000 – $120,000 a year', '$95,000–$120,000/year'],
    ['$120K-$150K/yr plus equity', '$120,000–$150,000/year'],
    ['Starting at $22.50 an hour', '$22.50/hour'],
    ['$6,500 to $7,000 monthly', '$6,500–$7,000/month'],
    ['$85,000 annually', '$85,000/year'],
  ])('%s', (text, want) => {
    const pay = payFromText(text);
    expect(pay && formatPay(pay)).toBe(want);
  });

  it('ignores dollar amounts without a pay unit or out of range', () => {
    expect(payFromText('We raised $40 million. Lunch stipend $15.')).toBeUndefined();
    expect(payFromText('Premium plan $5/month')).toBeUndefined();
    expect(payFromText('Fee $3 per hour of parking, pay $30 per hour')).toMatchObject({
      min: 30,
      unit: 'hour',
    });
  });
});

describe('notes from the page', () => {
  it('builds Pay, Benefits and Schedule from JSON-LD, hourly pay included', () => {
    const job = extractFromDocument(
      page('', {
        '@type': 'JobPosting',
        title: 'Help Desk Technician',
        hiringOrganization: { name: 'Fabrikam' },
        employmentType: ['FULL_TIME'],
        workHours: 'Mon–Fri, 8am–5pm',
        jobBenefits: '<ul><li>Medical, dental</li><li>401(k) match</li></ul>',
        baseSalary: {
          '@type': 'MonetaryAmount',
          currency: 'USD',
          value: { '@type': 'QuantitativeValue', minValue: 24, maxValue: 28, unitText: 'HOUR' },
        },
      }),
      'https://careers.fabrikam.example/jobs/1',
    );
    expect(job.salary).toBeUndefined();
    expect(job.notes).toBe(
      'Pay: $24–$28/hour\nBenefits: Medical, dental 401(k) match\nSchedule: Full-time, Mon–Fri, 8am–5pm',
    );
  });

  it('falls back to pay in the page text; yearly pay also fills Salary', () => {
    const job = extractFromDocument(
      page(
        '<p>Compensation: $95,000 - $120,000 per year</p><script>var x = "$1 per hour"</script>',
      ),
      'https://example.com/jobs/1',
    );
    expect(job.salary).toBe(95000);
    expect(job.notes).toBe('Pay: $95,000–$120,000/year');
    expect(job.via).toContain('text');
  });

  it('keeps hourly text pay out of Salary', () => {
    const job = extractFromDocument(page('<p>$18 - $21 an hour</p>'), 'https://example.com/j');
    expect(job.salary).toBeUndefined();
    expect(job.notes).toBe('Pay: $18–$21/hour');
  });

  it('prints other currencies by code', () => {
    const job = extractFromDocument(
      page('', {
        '@type': 'JobPosting',
        title: 'Analyst',
        baseSalary: { currency: 'EUR', value: { value: 50000, unitText: 'YEAR' } },
      }),
      'https://example.com/j',
    );
    expect(job.notes).toBe('Pay: EUR 50,000/year');
    // The Salary column is in dollars.
    expect(job.salary).toBeUndefined();
  });

  it('does not read a small amount with no unit as yearly pay', () => {
    const salary = (value: number) =>
      extractFromDocument(
        page('', {
          '@type': 'JobPosting',
          title: 'Analyst',
          baseSalary: { currency: 'USD', value: { value } },
        }),
        'https://example.com/j',
      ).salary;
    expect(salary(25)).toBeUndefined();
    expect(salary(90000)).toBe(90000);
  });

  it('has no notes when the page says nothing about pay or schedule', () => {
    expect(extractFromDocument(page('<p>Join us!</p>'), 'https://example.com/j').notes).toBe(
      undefined,
    );
  });
});

describe('title clean-up', () => {
  it('moves a work type out of the role', () => {
    const doc = new DOMParser().parseFromString(
      '<title>Data Analyst (Remote) - Talent Bridge</title>',
      'text/html',
    );
    expect(extractFromDocument(doc, 'https://example.com/j')).toMatchObject({
      role: 'Data Analyst',
      workType: 'Remote',
    });
  });

  it('drops "Careers" from a company name', () => {
    const doc = new DOMParser().parseFromString(
      '<title>Technical Support Specialist - Fabrikam Careers</title>',
      'text/html',
    );
    expect(extractFromDocument(doc, 'https://example.com/j').company).toBe('Fabrikam');
  });
});

describe('reading the page body', () => {
  const read = (body: string, title = 'Job') =>
    extractFromDocument(
      new DOMParser().parseFromString(`<title>${title}</title><body>${body}</body>`, 'text/html'),
      'https://example.com/jobs/1',
    );

  it('reads city and work type from the line under the title', () => {
    expect(
      read('<h1>Analyst</h1><p>Acme · El Segundo, CA (Hybrid, 3 days in office)</p>'),
    ).toMatchObject({
      city: 'El Segundo',
      workType: 'Hybrid',
    });
    expect(
      read('<h1>Analyst</h1><div><span>New York, New York</span> | <span>On-site</span></div>'),
    ).toMatchObject({
      city: 'New York',
      workType: 'On-site',
    });
  });

  it('ignores prose and text past the next heading', () => {
    const job = read(
      '<h1>PM</h1><p>Contoso is hiring in Seattle. This role is remote-friendly.</p><h2>About</h2><p>Remote · Austin, TX</p>',
    );
    expect(job.city).toBeUndefined();
    expect(job.workType).toBeUndefined();
  });

  it('reads a "Location:" line', () => {
    expect(
      read('<h1>Analyst</h1><h2>Details</h2><p>Location: Remote (United States)</p>'),
    ).toMatchObject({
      workType: 'Remote',
    });
    expect(read('<p>Job Location: Irvine, California</p>').city).toBe('Irvine');
  });

  it('uses the fuller company name from the header when it matches the title', () => {
    const job = read(
      '<h1>Tech</h1><p>Fabrikam Inc. · Torrance, California · On-site</p>',
      'Tech - Fabrikam Careers',
    );
    expect(job.company).toBe('Fabrikam Inc.');
    const other = read('<h1>Tech</h1><p>Engineering · Torrance, CA</p>', 'Tech - Fabrikam Careers');
    expect(other.company).toBe('Fabrikam');
  });

  it('uses the client as the company on agency posts', () => {
    const job = read(
      '<h1>Data Analyst</h1><p>Posted by Talent Bridge Staffing on behalf of our client, Contoso Health, a healthcare company.</p>',
      'Data Analyst | Talent Bridge Staffing',
    );
    expect(job).toMatchObject({ company: 'Contoso Health', agency: 'Talent Bridge Staffing' });
  });

  it('flags an agency post that keeps the client unnamed', () => {
    const job = read(
      '<p>We are recruiting on behalf of a client in fintech.</p>',
      'Analyst | Hays',
    );
    expect(job).toMatchObject({ company: 'Hays', agency: 'Hays' });
  });

  it('does not treat "our client success team" as an agency', () => {
    expect(read('<p>Join our client success team.</p>').agency).toBeUndefined();
  });
});
