"""NetworkX feature graph builder and deterministic plain-language feature tracer."""

import hashlib
from dataclasses import dataclass, field

import networkx as nx

from backend.graph.resolver import resolve_symbol
from backend.parser.models import (
    AuthCall,
    FetchCall,
    FunctionDef,
    ParsedFile,
    SupabaseCall,
    UIHandler,
)


@dataclass
class TracedFeature:
    """End-to-end traced feature from UI action to function/API route to DB table."""

    feature_id: str
    ui_label: str
    event_type: str
    component_name: str
    file_path: str
    line_number: int
    evidence_label: str  # "Found in code" | "Guess"
    description: str
    functions_called: list[dict] = field(default_factory=list)
    api_routes: list[dict] = field(default_factory=list)
    tables_touched: list[dict] = field(default_factory=list)
    auth_actions: list[dict] = field(default_factory=list)
    unresolved_reason: str | None = None


@dataclass
class ProjectGraphResult:
    """Complete Phase 2 analysis output."""

    graph: nx.DiGraph
    nodes: list[dict]
    edges: list[dict]
    features: list[TracedFeature]
    unresolved_guesses: list[TracedFeature]
    pulse_traced: int


def _is_known_ui_action(callee_name: str) -> bool:
    """Return True for concrete React state setters, router navigation, or DOM/UI calls."""
    base = callee_name.split(".")[-1]
    if len(base) > 3 and base.startswith("set") and base[3].isupper():
        return True
    if any(
        k in callee_name
        for k in (
            "classList.",
            "localStorage.",
            "document.getElementById",
            "document.querySelector",
            "window.open",
            "history.pushState",
        )
    ):
        return True
    return base in {
        "navigate",
        "push",
        "replace",
        "back",
        "dispatch",
        "reset",
        "toggle",
        "close",
        "open",
        "play",
        "pause",
        "focus",
        "showModal",
        "requestFullscreen",
        "exitFullscreen",
        "scrollIntoView",
    }


def _fn_key(file_path: str, name: str) -> str:
    return f"fn:{file_path}:{name}"


def _comp_key(file_path: str, name: str) -> str:
    return f"comp:{file_path}:{name}"


def _handler_key(h: UIHandler) -> str:
    return f"handler:{h.file_path}:{h.line_number}:{h.ui_label}"


def _route_key(route_type: str, path: str) -> str:
    return f"route:{route_type}:{path}"


def _table_key(table: str) -> str:
    return f"table:{table}"


def _auth_key(action: str) -> str:
    return f"auth:{action}"


def compute_stable_feature_id(
    file_path: str,
    handler_name: str | None,
    ui_label: str,
    event_type: str,
    api_routes: list[dict],
    tables_touched: list[dict],
    auth_actions: list[dict],
) -> str:
    """Compute a deterministic feature ID independent of line numbers."""
    handler_part = (handler_name or "").strip() or f"{ui_label.strip()}:{event_type.strip()}"
    targets = sorted(
        {
            *(f"route:{r.get('method', '')}:{r.get('path', '')}" for r in api_routes),
            *(f"table:{t.get('table', '')}" for t in tables_touched),
            *(f"auth:{a.get('action', '')}" for a in auth_actions),
        }
    )
    raw = f"{file_path.strip()}|{handler_part}|{'|'.join(targets)}"
    digest = hashlib.sha1(raw.encode("utf-8")).hexdigest()[:12]
    return f"feat_{digest}"


def build_project_graph(parsed_files: dict[str, ParsedFile]) -> ProjectGraphResult:
    """Build a NetworkX DiGraph and trace every UI handler end-to-end."""
    g = nx.DiGraph()

    def add_node(
        key: str,
        node_type: str,
        label: str,
        file_path: str | None = None,
        line_number: int | None = None,
        evidence_label: str = "Found in code",
        **metadata,
    ) -> None:
        if key not in g:
            g.add_node(
                key,
                node_key=key,
                node_type=node_type,
                label=label,
                file_path=file_path,
                line_number=line_number,
                evidence_label=evidence_label,
                metadata=metadata,
            )

    def add_edge(src: str, dst: str, edge_type: str, **metadata) -> None:
        if src in g and dst in g:
            g.add_edge(src, dst, source_key=src, target_key=dst, edge_type=edge_type, metadata=metadata)

    # Index API routes by path for fetch('/api/...') linking
    api_route_by_path: dict[str, tuple[str, ParsedFile]] = {}
    for pf in parsed_files.values():
        for route in pf.routes:
            rk = _route_key(route.route_type, route.path)
            add_node(
                rk,
                node_type="api_route" if route.route_type == "api" else "route",
                label=route.path,
                file_path=route.file_path,
                line_number=route.line_number,
                evidence_label=route.evidence_label,
                http_methods=route.http_methods,
            )
            if route.route_type == "api":
                api_route_by_path[route.path] = (rk, pf)
            elif route.component_name:
                res = resolve_symbol(pf.file_path, route.component_name, parsed_files)
                if res:
                    ck = _comp_key(res[0], res[1])
                    add_node(ck, "component", res[1], res[0], pf.functions.get(res[1], FunctionDef(res[1], res[0], 1, 1)).line_number)
                    add_edge(rk, ck, "renders")

    # Add all functions & components
    all_handlers: list[UIHandler] = []
    for pf in parsed_files.values():
        for fn in pf.functions.values():
            if fn.is_component:
                ck = _comp_key(pf.file_path, fn.name)
                add_node(ck, "component", fn.name, pf.file_path, fn.line_number)
            fk = _fn_key(pf.file_path, fn.name)
            add_node(fk, "function", fn.name, pf.file_path, fn.line_number)

            for h in fn.jsx_handlers:
                all_handlers.append(h)
                hk = _handler_key(h)
                add_node(hk, "handler", h.ui_label, h.file_path, h.line_number, event_type=h.event_type)
                if fn.is_component:
                    add_edge(_comp_key(pf.file_path, fn.name), hk, "has_handler")

        for h in pf.top_level_handlers:
            all_handlers.append(h)
            hk = _handler_key(h)
            add_node(hk, "handler", h.ui_label, h.file_path, h.line_number, event_type=h.event_type)

    def _resolve_with_scope(file_path: str, symbol_expr: str, scope_name: str | None = None) -> tuple[str, str] | None:
        if scope_name:
            pf_cur = parsed_files.get(file_path)
            if pf_cur:
                root_scope = scope_name.split(".")[0]
                for candidate in (f"{scope_name}.{symbol_expr}", f"{root_scope}.{symbol_expr}"):
                    if candidate in pf_cur.functions:
                        return (file_path, candidate)
        return resolve_symbol(file_path, symbol_expr, parsed_files)

    # Helper to add Supabase/Auth/Fetch/Call edges for a function node
    def wire_scope_edges(
        src_key: str,
        file_path: str,
        calls: list,
        fetches: list[FetchCall],
        supas: list[SupabaseCall],
        auths: list[AuthCall],
        scope_name: str | None = None,
    ) -> None:
        for sc in supas:
            tk = _table_key(sc.table)
            add_node(tk, "table", sc.table, sc.file_path, sc.line_number, evidence_label=sc.evidence_label)
            add_edge(src_key, tk, "touches_table", operation=sc.operation, file_path=sc.file_path, line_number=sc.line_number)

        for ac in auths:
            ak = _auth_key(ac.action)
            add_node(ak, "auth_action", ac.action, ac.file_path, ac.line_number)
            add_edge(src_key, ak, "authenticates", file_path=ac.file_path, line_number=ac.line_number)

        for fc in fetches:
            norm_path = fc.url.split("?")[0]
            if norm_path in api_route_by_path:
                rk, _ = api_route_by_path[norm_path]
                add_edge(src_key, rk, "fetches", method=fc.method, file_path=fc.file_path, line_number=fc.line_number)
            else:
                rk = _route_key("api", fc.url)
                add_node(rk, "api_route", fc.url, fc.file_path, fc.line_number, evidence_label=fc.evidence_label)
                add_edge(src_key, rk, "fetches", method=fc.method, file_path=fc.file_path, line_number=fc.line_number)

        for cref in calls:
            resolved = _resolve_with_scope(file_path, cref.callee_name, scope_name=scope_name)
            if resolved:
                dst_fk = _fn_key(resolved[0], resolved[1])
                add_edge(src_key, dst_fk, "calls", file_path=cref.file_path, line_number=cref.line_number)
            elif _is_known_ui_action(cref.callee_name):
                ui_fk = _fn_key(cref.file_path, cref.callee_name)
                add_node(ui_fk, "function", cref.callee_name, cref.file_path, cref.line_number, ui_action=True)
                add_edge(src_key, ui_fk, "calls", file_path=cref.file_path, line_number=cref.line_number)

    # Wire functions
    for pf in parsed_files.values():
        for fn in pf.functions.values():
            wire_scope_edges(
                _fn_key(pf.file_path, fn.name),
                pf.file_path,
                fn.calls,
                fn.fetch_calls,
                fn.supabase_calls,
                fn.auth_calls,
                scope_name=fn.name,
            )

    # Wire API route handlers (GET/POST/etc.) -> tables/functions inside the same route file
    for path_str, (rk, pf) in api_route_by_path.items():
        for fn in pf.functions.values():
            add_edge(rk, _fn_key(pf.file_path, fn.name), "handles")

    # Wire UI handlers -> target function or inline calls
    for h in all_handlers:
        hk = _handler_key(h)
        if h.target_name:
            resolved = _resolve_with_scope(h.file_path, h.target_name, scope_name=h.component_name)
            if resolved:
                add_edge(hk, _fn_key(resolved[0], resolved[1]), "calls", file_path=h.file_path, line_number=h.line_number)
            elif _is_known_ui_action(h.target_name):
                ui_fk = _fn_key(h.file_path, h.target_name)
                add_node(ui_fk, "function", h.target_name, h.file_path, h.line_number, ui_action=True)
                add_edge(hk, ui_fk, "calls", file_path=h.file_path, line_number=h.line_number)
        if h.is_inline:
            wire_scope_edges(
                hk,
                h.file_path,
                h.calls,
                h.fetch_calls,
                h.supabase_calls,
                h.auth_calls,
                scope_name=h.component_name,
            )

    # Trace every UI handler end-to-end via BFS on the graph
    project_has_backend = any(
        ndata["node_type"] in {"table", "api_route", "auth_action"}
        for _, ndata in g.nodes(data=True)
    )
    features: list[TracedFeature] = []
    unresolved_guesses: list[TracedFeature] = []
    seen_feature_ids: dict[str, int] = {}

    for idx, h in enumerate(all_handlers, start=1):
        hk = _handler_key(h)
        visited: set[str] = {hk}
        queue: list[str] = [hk]

        funcs_called: list[dict] = []
        apis_hit: list[dict] = []
        tables_hit: list[dict] = []
        auths_hit: list[dict] = []
        has_dynamic_guess = False

        while queue:
            cur = queue.pop(0)
            for _, nxt, edata in g.out_edges(cur, data=True):
                ndata = g.nodes[nxt]
                ntype = ndata["node_type"]
                if ntype == "function" and nxt not in visited:
                    funcs_called.append(
                        {
                            "name": ndata["label"],
                            "file_path": ndata["file_path"],
                            "line_number": ndata["line_number"],
                        }
                    )
                elif ntype == "api_route":
                    if ndata["evidence_label"] == "Guess":
                        has_dynamic_guess = True
                    apis_hit.append(
                        {
                            "path": ndata["label"],
                            "method": edata.get("metadata", {}).get("method", "UNKNOWN"),
                            "file_path": ndata["file_path"],
                            "line_number": ndata["line_number"],
                        }
                    )
                elif ntype == "table":
                    if ndata["evidence_label"] == "Guess":
                        has_dynamic_guess = True
                    tables_hit.append(
                        {
                            "table": ndata["label"],
                            "operation": edata.get("metadata", {}).get("operation", "query"),
                            "file_path": edata.get("metadata", {}).get("file_path", ndata["file_path"]),
                            "line_number": edata.get("metadata", {}).get("line_number", ndata["line_number"]),
                        }
                    )
                elif ntype == "auth_action":
                    auths_hit.append(
                        {
                            "action": ndata["label"],
                            "file_path": edata.get("metadata", {}).get("file_path", ndata["file_path"]),
                            "line_number": edata.get("metadata", {}).get("line_number", ndata["line_number"]),
                        }
                    )

                if nxt not in visited:
                    visited.add(nxt)
                    queue.append(nxt)

        # Determine evidence label: Found in code vs Guess
        reached_backend = bool(tables_hit or auths_hit or any(a["path"].split("?")[0] in api_route_by_path for a in apis_hit))
        has_ui_action = any(
            _is_known_ui_action(f["name"]) or len(funcs_called) > 0
            for f in funcs_called
        )
        if reached_backend and not has_dynamic_guess:
            ev_label = "Found in code"
            reason = None
        elif not project_has_backend and has_ui_action and not has_dynamic_guess:
            ev_label = "Found in code"
            reason = None
        elif has_ui_action and any(_is_known_ui_action(f["name"]) for f in funcs_called) and not has_dynamic_guess:
            ev_label = "Found in code"
            reason = None
        else:
            ev_label = "Guess"
            if has_dynamic_guess:
                reason = "Dynamic table name or API URL could not be statically resolved."
            elif h.target_name and not funcs_called:
                reason = f"Handler '{h.target_name}' could not be resolved to a local or imported function."
            else:
                reason = f"Handler '{h.handler_expr}' does not reach any Supabase table, auth action, or API route."

        # Update handler node evidence label if Guess
        g.nodes[hk]["evidence_label"] = ev_label

        # Build plain-language description
        action_verb = "Submitting" if h.event_type == "submit" else "Clicking"
        parts = [f"{action_verb} '{h.ui_label}' in {h.component_name} ({h.file_path}:{h.line_number})"]
        if funcs_called:
            fn_str = ", ".join(f"{f['name']} ({f['file_path']}:{f['line_number']})" for f in funcs_called[:3])
            parts.append(f"calls {fn_str}")
        if apis_hit:
            api_str = ", ".join(f"{a['method']} {a['path']}" for a in apis_hit[:2])
            parts.append(f"requests {api_str}")
        if tables_hit:
            tbl_str = ", ".join(f"{t['operation']} on '{t['table']}' ({t['file_path']}:{t['line_number']})" for t in tables_hit)
            parts.append(f"performs {tbl_str}")
        if auths_hit:
            auth_str = ", ".join(f"{a['action']} ({a['file_path']}:{a['line_number']})" for a in auths_hit)
            parts.append(f"runs Supabase auth {auth_str}")
        if ev_label == "Guess" and reason:
            parts.append(f"[Guess: {reason}]")

        base_fid = compute_stable_feature_id(
            file_path=h.file_path,
            handler_name=h.target_name or h.handler_expr,
            ui_label=h.ui_label,
            event_type=h.event_type,
            api_routes=apis_hit,
            tables_touched=tables_hit,
            auth_actions=auths_hit,
        )
        occ = seen_feature_ids.get(base_fid, 0)
        seen_feature_ids[base_fid] = occ + 1
        stable_fid = base_fid if occ == 0 else f"{base_fid}_{occ}"

        feat = TracedFeature(
            feature_id=stable_fid,
            ui_label=h.ui_label,
            event_type=h.event_type,
            component_name=h.component_name,
            file_path=h.file_path,
            line_number=h.line_number,
            evidence_label=ev_label,
            description=" -> ".join(parts) + ".",
            functions_called=funcs_called,
            api_routes=apis_hit,
            tables_touched=tables_hit,
            auth_actions=auths_hit,
            unresolved_reason=reason,
        )
        features.append(feat)
        if ev_label == "Guess":
            unresolved_guesses.append(feat)

    nodes_out = [dict(data) for _, data in g.nodes(data=True)]
    edges_out = [dict(data) for _, _, data in g.edges(data=True)]
    pulse_traced = sum(1 for f in features if f.evidence_label == "Found in code")

    return ProjectGraphResult(
        graph=g,
        nodes=nodes_out,
        edges=edges_out,
        features=features,
        unresolved_guesses=unresolved_guesses,
        pulse_traced=pulse_traced,
    )
