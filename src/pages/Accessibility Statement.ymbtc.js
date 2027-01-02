import { bindRabbitDiscovery } from 'public/rabbitDiscovery';
import { applyPolicyText } from 'public/publicPolicyRepair';
const policyText = [
  {
    "starts": "This statement was last updated on",
    "html": "<p>Last updated: 29 December 2026.</p><p>Shop-DopaDrop is operated by ALCHEMISE! COLLECTIVE (ABN 87 347 622 791), a sole-trader business. Shopping and discovering should work for people with different sensory, cognitive, physical and communication needs.</p>"
  },
  {
    "starts": "An accessible site allows visitors",
    "html": "<p>We aim to make our website and optional activities accessible and usable. Ordinary shopping and learning are not conditional on participating in an optional quest or game.</p>"
  },
  {
    "starts": "We have adapted this site in accordance with WCAG",
    "html": "<p>We work toward WCAG 2.2 Level AA. We do not currently claim verified full conformance. We continue reviewing keyboard operation, assistive technology, text alternatives, colour contrast, zoom, and reduced-motion preferences. We will update this statement after actual assessments.</p>"
  },
  {
    "starts": "Declaration of partial compliance",
    "html": "<h2>Third-party features</h2>"
  },
  {
    "starts": "The accessibility of certain pages",
    "html": "<p>Some third-party store features may have accessibility limitations. If you encounter a barrier, let us know so we can seek a reasonable alternative.</p>"
  },
  {
    "starts": "Accessibility arrangements in the organization",
    "html": "<h2>Alternative assistance</h2>"
  },
  {
    "starts": "[Enter a description of the accessibility arrangements",
    "html": "<p>If you cannot access product information, use a form or complete a store task, contact us to request assistance. You do not need to disclose a disability or medical condition.</p>"
  },
  {
    "starts": "If you find an accessibility issue",
    "html": "<p>Email <a href=\"mailto:dropusaline.shopdopadrop@gmail.com\">dropusaline.shopdopadrop@gmail.com</a> or use our <a href=\"/contact\">Contact page</a>. Tell us the page or feature, the barrier, and what assistance works best for you. Email is an alternative if the contact form is inaccessible. We aim to respond and use reports to prioritise fixes.</p>"
  }
];
$w.onReady(() => { const heading=$w('Text').find(el => /<h1[ >]/i.test(el.html||'') || /Accessibility Statement/i.test(el.text||'')); if(heading) heading.html='<h1>Accessibility at Shop-DopaDrop</h1><p>Accessibility Statement</p>'; applyPolicyText($w, policyText); bindRabbitDiscovery($w); });
