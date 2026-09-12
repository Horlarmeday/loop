import { ConceptDefinition, TopicDefinition } from '../types';

export const backendRestApisTopic: TopicDefinition = {
  id: 'backend-rest-apis',
  title: 'Backend & REST APIs',
};

export const backendRestApisConcepts: ConceptDefinition[] = [
  {
    id: 'rest-principles-http',
    topicId: 'backend-rest-apis',
    title: 'REST Architecture & HTTP Semantics',
    summary:
      'Core REST architectural constraints: uniform interface, stateless request cycles, resource-oriented URI modeling, and strict alignment with HTTP verb semantics (GET/POST/PUT/PATCH/DELETE) and status codes (2xx, 4xx, 5xx).',
    dependsOn: [],
    interviewW: 1.2,
  },
  {
    id: 'api-versioning-evolution',
    topicId: 'backend-rest-apis',
    title: 'API Versioning & Schema Evolution',
    summary:
      'Strategies for evolving public and internal APIs without breaking clients: URL path prefixing (/v1), header-based content negotiation, additive non-breaking schema expansions, and structured deprecation sun-setting.',
    dependsOn: ['rest-principles-http'],
    interviewW: 1.0,
  },
  {
    id: 'api-idempotency',
    topicId: 'backend-rest-apis',
    title: 'Idempotency Keys & Retry Semantics',
    summary:
      'Handling duplicate non-idempotent mutation requests (such as payment processing) using unique idempotency keys cached with short TTLs in fast stores to return original execution results safely.',
    dependsOn: ['rest-principles-http'],
    interviewW: 1.1,
  },
  {
    id: 'api-pagination-filtering',
    topicId: 'backend-rest-apis',
    title: 'Pagination, Sorting & Complex Filtering',
    summary:
      'Designing high-volume collection endpoints: evaluating offset/limit pagination versus cursor/keyset pagination across mutable real-time datasets, compound sorting orders, and URL query filter conventions.',
    dependsOn: ['rest-principles-http'],
    interviewW: 1.0,
  },
  {
    id: 'api-rate-limiting',
    topicId: 'backend-rest-apis',
    title: 'Rate Limiting & Traffic Throttling',
    summary:
      'Protecting backend resources against abusive traffic spikes using token bucket, leaky bucket, or sliding window log algorithms, and communicating quotas via standard HTTP 429 and Retry-After headers.',
    dependsOn: ['rest-principles-http'],
    interviewW: 1.1,
  },
  {
    id: 'auth-tokens-oauth',
    topicId: 'backend-rest-apis',
    title: 'Authentication, JWTs & OAuth 2.0 / OIDC',
    summary:
      'Implementing secure stateless and stateful authentication: JSON Web Token (JWT) signing, asymmetric key rotation (JWKS), OAuth 2.0 authorization code flows with PKCE, and refresh token revocation patterns.',
    dependsOn: ['rest-principles-http'],
    interviewW: 1.2,
  },
  {
    id: 'api-authorization-rbac',
    topicId: 'backend-rest-apis',
    title: 'Authorization Models: RBAC & ABAC',
    summary:
      'Enforcing fine-grained access control across API routes: Role-Based Access Control (RBAC), Attribute-Based Access Control (ABAC), tenant isolation in multi-tenant systems, and defense-in-depth middleware guards.',
    dependsOn: ['auth-tokens-oauth'],
    interviewW: 1.0,
  },
  {
    id: 'input-validation-serialization',
    topicId: 'backend-rest-apis',
    title: 'Input Validation, Sanitization & Schema Contracts',
    summary:
      'Hardening API perimeter boundaries against injection attacks and malformed payloads using runtime schema validators (e.g. Zod, JSON Schema), strict typing, payload size limits, and sanitized serialization.',
    dependsOn: ['rest-principles-http'],
    interviewW: 1.0,
  },
  {
    id: 'backend-caching-http',
    topicId: 'backend-rest-apis',
    title: 'HTTP Caching & Conditional Requests',
    summary:
      'Leveraging HTTP caching semantics: Cache-Control directives (public, private, max-age, stale-while-revalidate), ETag generation, Last-Modified headers, and short-circuiting with 304 Not Modified responses.',
    dependsOn: ['rest-principles-http'],
    interviewW: 0.9,
  },
  {
    id: 'api-observability-tracing',
    topicId: 'backend-rest-apis',
    title: 'API Observability: Structured Logging & Distributed Tracing',
    summary:
      'Instrumenting backend endpoints for production diagnostics: injecting correlation and trace IDs (W3C Trace Context) into request headers, structured JSON logging, and exporting OpenTelemetry metrics and spans.',
    dependsOn: ['rest-principles-http'],
    interviewW: 1.0,
  },
];
