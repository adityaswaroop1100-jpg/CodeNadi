"""Data models for parsed JS/TS/TSX/SQL artifacts."""

from dataclasses import dataclass, field


@dataclass
class ImportSpec:
    source: str
    local_name: str
    imported_name: str
    is_default: bool = False
    is_namespace: bool = False
    line_number: int = 1


@dataclass
class ExportSpec:
    exported_name: str
    local_name: str
    is_default: bool = False
    source_reexport: str | None = None
    line_number: int = 1


@dataclass
class SupabaseCall:
    table: str
    operation: str  # select | insert | update | upsert | delete | query
    file_path: str
    line_number: int
    evidence_label: str = "Found in code"


@dataclass
class FetchCall:
    url: str
    method: str  # GET | POST | PUT | PATCH | DELETE | UNKNOWN
    file_path: str
    line_number: int
    evidence_label: str = "Found in code"


@dataclass
class AuthCall:
    action: str  # signInWithPassword | signUp | signOut | getUser | getSession | ...
    file_path: str
    line_number: int
    evidence_label: str = "Found in code"


@dataclass
class FunctionCallRef:
    callee_name: str  # e.g. "saveNote" or "notesApi.create"
    file_path: str
    line_number: int


@dataclass
class UIHandler:
    event_type: str  # click | submit | action
    handler_expr: str
    target_name: str | None
    ui_label: str
    element_tag: str
    component_name: str
    file_path: str
    line_number: int
    is_inline: bool = False
    calls: list[FunctionCallRef] = field(default_factory=list)
    fetch_calls: list[FetchCall] = field(default_factory=list)
    supabase_calls: list[SupabaseCall] = field(default_factory=list)
    auth_calls: list[AuthCall] = field(default_factory=list)


@dataclass
class FunctionDef:
    name: str
    file_path: str
    line_number: int
    end_line: int
    is_component: bool = False
    calls: list[FunctionCallRef] = field(default_factory=list)
    fetch_calls: list[FetchCall] = field(default_factory=list)
    supabase_calls: list[SupabaseCall] = field(default_factory=list)
    auth_calls: list[AuthCall] = field(default_factory=list)
    jsx_handlers: list[UIHandler] = field(default_factory=list)
    rendered_components: list[str] = field(default_factory=list)


@dataclass
class RouteDef:
    path: str
    route_type: str  # page | api
    file_path: str
    line_number: int
    component_name: str | None = None
    http_methods: list[str] = field(default_factory=list)
    evidence_label: str = "Found in code"


@dataclass
class ParsedFile:
    file_path: str  # relative to repo root, POSIX style
    imports: list[ImportSpec] = field(default_factory=list)
    exports: list[ExportSpec] = field(default_factory=list)
    functions: dict[str, FunctionDef] = field(default_factory=dict)
    routes: list[RouteDef] = field(default_factory=list)
    top_level_handlers: list[UIHandler] = field(default_factory=list)
    top_level_calls: list[FunctionCallRef] = field(default_factory=list)
    top_level_fetch_calls: list[FetchCall] = field(default_factory=list)
    top_level_supabase_calls: list[SupabaseCall] = field(default_factory=list)
    top_level_auth_calls: list[AuthCall] = field(default_factory=list)
