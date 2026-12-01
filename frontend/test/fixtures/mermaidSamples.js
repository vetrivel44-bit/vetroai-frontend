// One realistic diagram of every Mermaid type the model is taught to write
// (backend/src/services/visualsPrompt.js), the way models actually write
// them: styling lines included. Used by test/mermaidCode.test.js (the
// clean-ups keep every structural line) and run through the real renderer in
// the browser when diagram code changes.

export const MERMAID_SAMPLES = {
  flowchart: `flowchart TD
    A["Start"] --> B{"Valid?"}
    B -- Yes --> C["Save"]
    B -- No --> D["Show error"]
    classDef warn fill:#ffeb3b
    class D warn
    style A fill:#f9f`,
  classDiagram: `classDiagram
    class User {
        <<abstract>>
        -userId : int
        +login() void
    }
    class Student {
        -studentId : int
    }
    class Book~T~
    User <|-- Student
    Book "1" *-- "1..*" BookCopy : composed of
    Library o-- Book : holds
    style User fill:#ff0`,
  sequenceDiagram: `sequenceDiagram
    participant U as User
    participant S as Server
    U->>S: Login request
    activate S
    S-->>U: Token
    deactivate S
    Note over U,S: Session starts`,
  stateDiagram: `stateDiagram-v2
    [*] --> Idle
    Idle --> Running : start
    Running --> Idle : stop
    state Running {
        [*] --> Working
    }
    classDef busy fill:#f00
    class Running busy
    Running --> [*]`,
  erDiagram: `erDiagram
    CUSTOMER ||--o{ ORDER : places
    ORDER ||--|{ LINE_ITEM : contains
    CUSTOMER {
        string name
        string email
    }`,
  gantt: `gantt
    title Project plan
    dateFormat YYYY-MM-DD
    section Design
    Wireframes :a1, 2026-01-01, 7d
    section Build
    Frontend :after a1, 14d`,
  mindmap: `mindmap
  root((Biology))
    Cells
      Plant cell
      Animal cell
    Genetics`,
  pie: `pie title Market share
    "China" : 60
    "Europe" : 22
    "Others" : 18`,
  timeline: `timeline
    title History of the web
    1991 : First website
    2004 : Web 2.0`,
  journey: `journey
    title Buying a book
    section Search
      Find the book: 5: User
    section Pay
      Checkout: 3: User`,
};

// Lines that are styling, per type: the only lines the clean-up may remove.
export const STYLING_LINE = /^\s*(style|classDef|cssClass|linkStyle)\s|^\s*class\s+[\w,]+\s+\w+\s*$/;
