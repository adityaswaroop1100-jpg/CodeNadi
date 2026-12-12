"""Tree-sitter parser for JS, JSX, TS, and TSX files."""

import os
from pathlib import Path

import tree_sitter
import tree_sitter_javascript as tsjs
import tree_sitter_typescript as tsts

from backend.parser.models import (
    AuthCall,
    ExportSpec,
    FetchCall,
    FunctionCallRef,
    FunctionDef,
    ImportSpec,
    ParsedFile,
    RouteDef,
    SupabaseCall,
    UIHandler,
)

_SKIP_DIRS = {".git", "node_modules", ".next", "dist", "build", ".venv", "__pycache__"}
_SUPPORTED_EXTS = {".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs"}

_JS_LANG = tree_sitter.Language(tsjs.language())
_TS_LANG = tree_sitter.Language(tsts.language_typescript())
_TSX_LANG = tree_sitter.Language(tsts.language_tsx())

_SUPABASE_OPS = {"select", "insert", "update", "upsert", "delete"}
_SUPABASE_AUTH_OPS = {
    "signInWithPassword",
    "signInWithOAuth",
    "signInWithOtp",
    "signUp",
    "signOut",
    "getUser",
    "getSession",
    "resetPasswordForEmail",
}
_HTTP_METHODS = {"GET", "POST", "PUT", "PATCH", "DELETE"}
_UI_EVENT_ATTRS = {"onClick": "click", "onSubmit": "submit", "action": "action"}


def _parser_for_ext(ext: str) -> tree_sitter.Parser:
    if ext == ".tsx":
        return tree_sitter.Parser(_TSX_LANG)
    if ext == ".ts":
        return tree_sitter.Parser(_TS_LANG)
    return tree_sitter.Parser(_JS_LANG)


def _node_text(node: tree_sitter.Node, src: bytes) -> str:
    return src[node.start_byte : node.end_byte].decode("utf-8", errors="replace")


def _strip_quotes(text: str) -> str:
    if len(text) >= 2 and text[0] in {"'", '"', "`"} and text[-1] == text[0]:
        return text[1:-1]
    return text


def _is_static_string(node: tree_sitter.Node, src: bytes) -> tuple[bool, str]:
    if node.type == "string":
        return True, _strip_quotes(_node_text(node, src))
    if node.type == "template_string":
        has_sub = any(c.type == "template_substitution" for c in node.children)
        text = _strip_quotes(_node_text(node, src))
        return (not has_sub), text
    return False, _node_text(node, src)


def _line(node: tree_sitter.Node) -> int:
    return node.start_point[0] + 1


def _find_child_by_type(node: tree_sitter.Node, *types: str) -> tree_sitter.Node | None:
    for child in node.children:
        if child.type in types:
            return child
    return None


def _extract_imports(root: tree_sitter.Node, src: bytes) -> list[ImportSpec]:
    imports: list[ImportSpec] = []
    for child in root.children:
        if child.type != "import_statement":
            continue
        source_node = child.child_by_field_name("source")
        if source_node is None:
            continue
        source = _strip_quotes(_node_text(source_node, src))
        line_num = _line(child)

        clause = _find_child_by_type(child, "import_clause")
        if clause is None:
            continue

        for item in clause.children:
            if item.type == "identifier":
                local = _node_text(item, src)
                imports.append(
                    ImportSpec(
                        source=source,
                        local_name=local,
                        imported_name="default",
                        is_default=True,
                        line_number=line_num,
                    )
                )
            elif item.type == "namespace_import":
                ident = _find_child_by_type(item, "identifier")
                if ident:
                    imports.append(
                        ImportSpec(
                            source=source,
                            local_name=_node_text(ident, src),
                            imported_name="*",
                            is_namespace=True,
                            line_number=line_num,
                        )
                    )
            elif item.type == "named_imports":
                for spec in item.children:
                    if spec.type != "import_specifier":
                        continue
                    name_node = spec.child_by_field_name("name")
                    alias_node = spec.child_by_field_name("alias")
                    if name_node is None:
                        continue
                    imp_name = _node_text(name_node, src)
                    local = _node_text(alias_node, src) if alias_node else imp_name
                    imports.append(
                        ImportSpec(
                            source=source,
                            local_name=local,
                            imported_name=imp_name,
                            line_number=line_num,
                        )
                    )
    return imports


def _extract_exports(root: tree_sitter.Node, src: bytes) -> list[ExportSpec]:
    exports: list[ExportSpec] = []
    for child in root.children:
        if child.type != "export_statement":
            continue
        line_num = _line(child)
        text = _node_text(child, src)
        is_default = "export default" in text[:30]
        source_node = child.child_by_field_name("source")
        reexport_src = _strip_quotes(_node_text(source_node, src)) if source_node else None

        decl = child.child_by_field_name("declaration")
        if decl is not None:
            if decl.type in {"function_declaration", "generator_function_declaration", "class_declaration"}:
                name_node = decl.child_by_field_name("name")
                local = _node_text(name_node, src) if name_node else "default"
                exports.append(
                    ExportSpec(
                        exported_name="default" if is_default else local,
                        local_name=local,
                        is_default=is_default,
                        line_number=line_num,
                    )
                )
            elif decl.type in {"lexical_declaration", "variable_declaration"}:
                for dec in decl.children:
                    if dec.type == "variable_declarator":
                        name_node = dec.child_by_field_name("name")
                        if name_node:
                            local = _node_text(name_node, src)
                            exports.append(
                                ExportSpec(
                                    exported_name="default" if is_default else local,
                                    local_name=local,
                                    is_default=is_default,
                                    line_number=line_num,
                                )
                            )
            continue

        clause = _find_child_by_type(child, "export_clause")
        if clause is not None:
            for spec in clause.children:
                if spec.type != "export_specifier":
                    continue
                name_node = spec.child_by_field_name("name")
                alias_node = spec.child_by_field_name("alias")
                if name_node:
                    local = _node_text(name_node, src)
                    exp_name = _node_text(alias_node, src) if alias_node else local
                    exports.append(
                        ExportSpec(
                            exported_name=exp_name,
                            local_name=local,
                            source_reexport=reexport_src,
                            line_number=line_num,
                        )
                    )
            continue

        if is_default:
            val_node = child.child_by_field_name("value")
            if val_node is None:
                # e.g. export default HomePage;
                for sub in child.children:
                    if sub.type == "identifier":
                        val_node = sub
                        break
            if val_node and val_node.type == "identifier":
                local = _node_text(val_node, src)
                exports.append(
                    ExportSpec(
                        exported_name="default",
                        local_name=local,
                        is_default=True,
                        line_number=line_num,
                    )
                )
            else:
                exports.append(
                    ExportSpec(
                        exported_name="default",
                        local_name="default",
                        is_default=True,
                        line_number=line_num,
                    )
                )
    return exports


def _detect_nextjs_file_route(rel_path: str, exports: list[ExportSpec]) -> RouteDef | None:
    parts = rel_path.split("/")
    # Strip leading src/ if present
    if parts and parts[0] == "src":
        parts = parts[1:]

    if len(parts) < 2:
        return None

    # Next.js App Router: app/**/page.tsx or app/api/**/route.ts
    if parts[0] == "app":
        filename = parts[-1]
        stem = filename.rsplit(".", 1)[0]
        raw_segs = [s for s in parts[1:-1] if not (s.startswith("(") and s.endswith(")"))]
        route_path = "/" + "/".join(raw_segs)
        if stem == "page":
            comp_name = next((e.local_name for e in exports if e.is_default), None)
            return RouteDef(
                path=route_path or "/",
                route_type="page",
                file_path=rel_path,
                line_number=1,
                component_name=comp_name,
            )
        if stem == "route":
            methods = [e.exported_name for e in exports if e.exported_name in _HTTP_METHODS]
            return RouteDef(
                path=route_path or "/",
                route_type="api",
                file_path=rel_path,
                line_number=1,
                http_methods=methods,
            )

    # Next.js Pages Router: pages/**/*.tsx
    if parts[0] == "pages":
        filename = parts[-1]
        stem = filename.rsplit(".", 1)[0]
        if stem.startswith("_"):
            return None
        segs = parts[1:-1] + ([] if stem == "index" else [stem])
        route_path = "/" + "/".join(segs)
        if len(parts) >= 2 and parts[1] == "api":
            return RouteDef(
                path=route_path or "/api",
                route_type="api",
                file_path=rel_path,
                line_number=1,
                http_methods=["HANDLER"],
            )
        comp_name = next((e.local_name for e in exports if e.is_default), None)
        return RouteDef(
            path=route_path or "/",
            route_type="page",
            file_path=rel_path,
            line_number=1,
            component_name=comp_name,
        )

    return None


def _unwrap_member_chain(node: tree_sitter.Node, src: bytes) -> list[tuple[str, tree_sitter.Node]]:
    """Return chain of (method_or_prop_name, call_or_member_node) left-to-right."""
    chain: list[tuple[str, tree_sitter.Node]] = []
    cur: tree_sitter.Node | None = node
    while cur is not None:
        if cur.type == "call_expression":
            fn = cur.child_by_field_name("function")
            if fn and fn.type == "member_expression":
                prop = fn.child_by_field_name("property")
                if prop:
                    chain.append((_node_text(prop, src), cur))
                cur = fn.child_by_field_name("object")
                continue
            elif fn and fn.type == "identifier":
                chain.append((_node_text(fn, src), cur))
                break
        elif cur.type == "member_expression":
            prop = cur.child_by_field_name("property")
            if prop:
                chain.append((_node_text(prop, src), cur))
            cur = cur.child_by_field_name("object")
            continue
        elif cur.type == "identifier":
            chain.append((_node_text(cur, src), cur))
            break
        break
    chain.reverse()
    return chain


def _extract_fetch_method(args_node: tree_sitter.Node | None, src: bytes) -> str:
    if args_node is None:
        return "GET"
    named_args = [c for c in args_node.children if c.type not in {"(", ")", ","}]
    if len(named_args) < 2:
        return "GET"
    opts = named_args[1]
    if opts.type == "object":
        for prop in opts.children:
            if prop.type == "pair":
                key = prop.child_by_field_name("key")
                val = prop.child_by_field_name("value")
                if key and _strip_quotes(_node_text(key, src)) == "method" and val:
                    is_static, m = _is_static_string(val, src)
                    if is_static:
                        return m.upper()
    return "UNKNOWN"


def _extract_jsx_text(jsx_elem: tree_sitter.Node, src: bytes) -> str:
    """Extract visible text label from a JSX element (including nested text, i18n, and aria-label)."""
    parts: list[str] = []

    def collect(node: tree_sitter.Node) -> None:
        for child in node.children:
            if child.type == "jsx_text":
                txt = " ".join(_node_text(child, src).split())
                if txt:
                    parts.append(txt)
            elif child.type == "jsx_expression" and len(child.children) >= 2:
                inner = child.children[1]
                ok, s = _is_static_string(inner, src)
                if ok and s:
                    parts.append(s)
            elif child.type == "jsx_element":
                collect(child)

    collect(jsx_elem)
    if parts:
        return " ".join(parts)

    # Check aria-label / title / value / data-testid / id on opening tag
    opening = _find_child_by_type(jsx_elem, "jsx_opening_element", "jsx_self_closing_element")
    if opening:
        for attr in opening.children:
            if attr.type != "jsx_attribute":
                continue
            name_node = attr.children[0] if attr.children else None
            if name_node and _node_text(name_node, src) in {"aria-label", "title", "value", "data-testid", "id"}:
                val_node = attr.children[2] if len(attr.children) >= 3 else None
                if val_node:
                    is_static, val = _is_static_string(val_node, src)
                    if is_static and val:
                        return val
    return ""


def _walk_scope(
    node: tree_sitter.Node,
    src: bytes,
    file_path: str,
    component_name: str,
    calls: list[FunctionCallRef],
    fetch_calls: list[FetchCall],
    supabase_calls: list[SupabaseCall],
    auth_calls: list[AuthCall],
    jsx_handlers: list[UIHandler],
    rendered_components: list[str],
    routes: list[RouteDef],
    seen_call_nodes: set[int],
) -> None:
    """Walk an AST subtree collecting calls, Supabase/fetch/auth calls, JSX handlers, and routes."""
    if node.type == "call_expression" and node.start_byte not in seen_call_nodes:
        chain = _unwrap_member_chain(node, src)
        names = [c[0] for c in chain]

        # 1. Supabase .from('table').<op>(...)
        if "from" in names:
            from_idx = names.index("from")
            from_call = chain[from_idx][1]
            if from_call.type == "call_expression":
                seen_call_nodes.add(node.start_byte)
                seen_call_nodes.add(from_call.start_byte)
                args_node = from_call.child_by_field_name("arguments")
                arg_nodes = (
                    [c for c in args_node.children if c.type not in {"(", ")", ","}]
                    if args_node
                    else []
                )
                if arg_nodes:
                    is_static, table_name = _is_static_string(arg_nodes[0], src)
                    evidence = "Found in code" if is_static else "Guess"
                    if not is_static:
                        table_name = f"<dynamic:{table_name}>"
                else:
                    table_name = "<unknown>"
                    evidence = "Guess"

                op = "query"
                for nm in names[from_idx + 1 :]:
                    if nm in _SUPABASE_OPS:
                        op = nm
                        break
                supabase_calls.append(
                    SupabaseCall(
                        table=table_name,
                        operation=op,
                        file_path=file_path,
                        line_number=_line(from_call),
                        evidence_label=evidence,
                    )
                )

        # 2. Supabase .auth.<op>(...)
        elif "auth" in names:
            auth_idx = names.index("auth")
            for nm, cnode in chain[auth_idx + 1 :]:
                if nm in _SUPABASE_AUTH_OPS:
                    seen_call_nodes.add(node.start_byte)
                    auth_calls.append(
                        AuthCall(
                            action=nm,
                            file_path=file_path,
                            line_number=_line(cnode),
                        )
                    )
                    break

        # 3. fetch('/api/...') or axios.<method>('/api/...')
        elif names and names[0] == "fetch":
            seen_call_nodes.add(node.start_byte)
            args_node = node.child_by_field_name("arguments")
            arg_nodes = (
                [c for c in args_node.children if c.type not in {"(", ")", ","}]
                if args_node
                else []
            )
            if arg_nodes:
                is_static, url = _is_static_string(arg_nodes[0], src)
                method = _extract_fetch_method(args_node, src)
                fetch_calls.append(
                    FetchCall(
                        url=url,
                        method=method,
                        file_path=file_path,
                        line_number=_line(node),
                        evidence_label="Found in code" if is_static else "Guess",
                    )
                )
        elif len(names) >= 2 and names[0] == "axios" and names[1].upper() in _HTTP_METHODS:
            seen_call_nodes.add(node.start_byte)
            args_node = node.child_by_field_name("arguments")
            arg_nodes = (
                [c for c in args_node.children if c.type not in {"(", ")", ","}]
                if args_node
                else []
            )
            if arg_nodes:
                is_static, url = _is_static_string(arg_nodes[0], src)
                fetch_calls.append(
                    FetchCall(
                        url=url,
                        method=names[1].upper(),
                        file_path=file_path,
                        line_number=_line(node),
                        evidence_label="Found in code" if is_static else "Guess",
                    )
                )
        elif names and names[-1] == "addEventListener":
            seen_call_nodes.add(node.start_byte)
            args_node = node.child_by_field_name("arguments")
            arg_nodes = (
                [c for c in args_node.children if c.type not in {"(", ")", ","}]
                if args_node
                else []
            )
            if len(arg_nodes) >= 2:
                ok_ev, ev_name = _is_static_string(arg_nodes[0], src)
                if ok_ev and ev_name in {"click", "submit"}:
                    cb = arg_nodes[1]
                    is_inl = cb.type in {"arrow_function", "function_expression"}
                    target_ident = _node_text(cb, src) if cb.type in {"identifier", "member_expression"} else None
                    _inl_c: list[FunctionCallRef] = []
                    _inl_s: list[SupabaseCall] = []
                    _inl_a: list[AuthCall] = []
                    _inl_f: list[FetchCall] = []
                    if is_inl:
                        _inl_h: list[UIHandler] = []
                        _inl_r: list[RouteDef] = []
                        _inl_rc: list[tuple[str, int]] = []
                        _walk_scope(
                            cb,
                            src,
                            file_path,
                            component_name,
                            _inl_c,
                            _inl_s,
                            _inl_a,
                            _inl_f,
                            _inl_h,
                            _inl_r,
                            _inl_rc,
                            seen_call_nodes,
                        )
                    fn_node = node.child_by_field_name("function")
                    recv_text = _node_text(fn_node.child_by_field_name("object"), src) if fn_node and fn_node.child_by_field_name("object") else ""
                    import re as _re
                    sel_m = _re.search(r"""(?:getElementById|querySelector|\$)\(\s*['"]#?([A-Za-z0-9_\-]+)['"]\s*\)""", recv_text)
                    el_name = ".".join(names[:-1]) or "element"
                    expr_str = f"#{sel_m.group(1)}" if sel_m else _node_text(cb, src)[:60]
                    jsx_handlers.append(
                        UIHandler(
                            event_type=ev_name,
                            handler_expr=expr_str,
                            target_name=target_ident,
                            ui_label=f"{el_name} ({ev_name})",
                            element_tag="dom",
                            component_name=component_name,
                            file_path=file_path,
                            line_number=_line(node),
                            is_inline=is_inl,
                            calls=_inl_c,
                            fetch_calls=_inl_f,
                            supabase_calls=_inl_s,
                            auth_calls=_inl_a,
                        )
                    )
        else:
            # Generic function call
            fn_node = node.child_by_field_name("function")
            if fn_node is not None:
                callee = _node_text(fn_node, src)
                if callee not in {"console.log", "console.error", "console.warn", "setState"}:
                    calls.append(
                        FunctionCallRef(
                            callee_name=callee,
                            file_path=file_path,
                            line_number=_line(node),
                        )
                    )

    # 4. JSX elements: UI handlers, rendered components, and <Route ... />
    if node.type in {"jsx_element", "jsx_self_closing_element"}:
        opening = (
            node
            if node.type == "jsx_self_closing_element"
            else _find_child_by_type(node, "jsx_opening_element")
        )
        if opening:
            tag_node = opening.child_by_field_name("name") or (
                opening.children[1] if len(opening.children) > 1 else None
            )
            tag_name = _node_text(tag_node, src) if tag_node else "element"
            if tag_name and tag_name[0].isupper() and tag_name != "Route":
                if tag_name not in rendered_components:
                    rendered_components.append(tag_name)

            # React Router <Route path="/x" element={<Comp />} />
            if tag_name == "Route":
                route_path = None
                comp_ref = None
                for attr in opening.children:
                    if attr.type != "jsx_attribute":
                        continue
                    aname = _node_text(attr.children[0], src)
                    aval = attr.children[2] if len(attr.children) >= 3 else None
                    if aname == "path" and aval:
                        ok, p = _is_static_string(aval, src)
                        if ok:
                            route_path = p
                    elif aname in {"element", "component"} and aval:
                        txt = _node_text(aval, src)
                        # Extract component identifier from {<Comp />} or {Comp}
                        cleaned = txt.strip("{}<> /")
                        if cleaned:
                            comp_ref = cleaned.split()[0]
                if route_path:
                    routes.append(
                        RouteDef(
                            path=route_path,
                            route_type="page",
                            file_path=file_path,
                            line_number=_line(opening),
                            component_name=comp_ref,
                        )
                    )

            # UI event attributes (onClick, onSubmit, action)
            for attr in opening.children:
                if attr.type != "jsx_attribute":
                    continue
                aname = _node_text(attr.children[0], src)
                if aname not in _UI_EVENT_ATTRS:
                    continue
                aval = attr.children[2] if len(attr.children) >= 3 else None
                if aval is None:
                    continue

                expr_node = (
                    _find_child_by_type(aval, "arrow_function", "function_expression", "identifier", "member_expression")
                    if aval.type == "jsx_expression"
                    else aval
                )
                if expr_node is None and aval.type == "jsx_expression" and len(aval.children) >= 2:
                    expr_node = aval.children[1]

                expr_text = _node_text(expr_node, src) if expr_node else _node_text(aval, src)
                ui_label = _extract_jsx_text(node, src) if node.type == "jsx_element" else ""
                if not ui_label:
                    ui_label = f"{tag_name} ({aname})"

                is_inline = expr_node is not None and expr_node.type in {"arrow_function", "function_expression"}
                target_name = None
                inline_calls: list[FunctionCallRef] = []
                inline_fetches: list[FetchCall] = []
                inline_supa: list[SupabaseCall] = []
                inline_auth: list[AuthCall] = []

                if is_inline and expr_node is not None:
                    _walk_scope(
                        expr_node,
                        src,
                        file_path,
                        component_name,
                        inline_calls,
                        inline_fetches,
                        inline_supa,
                        inline_auth,
                        [],
                        [],
                        [],
                        seen_call_nodes,
                    )
                    if len(inline_calls) == 1 and not inline_supa and not inline_fetches:
                        target_name = inline_calls[0].callee_name
                elif expr_node is not None and expr_node.type in {"identifier", "member_expression"}:
                    target_name = _node_text(expr_node, src)

                jsx_handlers.append(
                    UIHandler(
                        event_type=_UI_EVENT_ATTRS[aname],
                        handler_expr=expr_text,
                        target_name=target_name,
                        ui_label=ui_label,
                        element_tag=tag_name,
                        component_name=component_name,
                        file_path=file_path,
                        line_number=_line(attr),
                        is_inline=is_inline,
                        calls=inline_calls,
                        fetch_calls=inline_fetches,
                        supabase_calls=inline_supa,
                        auth_calls=inline_auth,
                    )
                )
                # Do not recurse into the same inline handler again as outer component body
                if is_inline:
                    continue

    for child in node.children:
        # Nested function declarations/expressions are registered separately in _extract_functions
        if child.type in {"function_declaration", "generator_function_declaration"}:
            continue
        if child.type in {"lexical_declaration", "variable_declaration"}:
            has_fn = any(
                dec.type == "variable_declarator"
                and (val := dec.child_by_field_name("value")) is not None
                and val.type in {"arrow_function", "function_expression"}
                for dec in child.children
            )
            if has_fn:
                continue
        _walk_scope(
            child,
            src,
            file_path,
            component_name,
            calls,
            fetch_calls,
            supabase_calls,
            auth_calls,
            jsx_handlers,
            rendered_components,
            routes,
            seen_call_nodes,
        )


def _extract_functions(
    root: tree_sitter.Node,
    src: bytes,
    file_path: str,
    routes: list[RouteDef],
) -> dict[str, FunctionDef]:
    functions: dict[str, FunctionDef] = {}
    seen_call_nodes: set[int] = set()

    def register_fn(name: str, fn_node: tree_sitter.Node, parent_name: str | None = None) -> None:
        qualified_name = f"{parent_name}.{name}" if parent_name else name
        calls: list[FunctionCallRef] = []
        fetch_calls: list[FetchCall] = []
        supabase_calls: list[SupabaseCall] = []
        auth_calls: list[AuthCall] = []
        jsx_handlers: list[UIHandler] = []
        rendered_components: list[str] = []

        body = fn_node.child_by_field_name("body") or fn_node
        _walk_scope(
            body,
            src,
            file_path,
            qualified_name,
            calls,
            fetch_calls,
            supabase_calls,
            auth_calls,
            jsx_handlers,
            rendered_components,
            routes,
            seen_call_nodes,
        )
        is_comp = (parent_name is None) and (
            bool(jsx_handlers) or bool(rendered_components) or (name[:1].isupper())
        )
        functions[qualified_name] = FunctionDef(
            name=qualified_name,
            file_path=file_path,
            line_number=_line(fn_node),
            end_line=fn_node.end_point[0] + 1,
            is_component=is_comp,
            calls=calls,
            fetch_calls=fetch_calls,
            supabase_calls=supabase_calls,
            auth_calls=auth_calls,
            jsx_handlers=jsx_handlers,
            rendered_components=rendered_components,
        )
        # Also register any nested functions inside body
        visit_nested(body, qualified_name)

    def visit_nested(node: tree_sitter.Node, parent_name: str) -> None:
        for child in node.children:
            if child.type in {"function_declaration", "generator_function_declaration"}:
                name_node = child.child_by_field_name("name")
                if name_node:
                    register_fn(_node_text(name_node, src), child, parent_name=parent_name)
            elif child.type in {"lexical_declaration", "variable_declaration"}:
                for dec in child.children:
                    if dec.type != "variable_declarator":
                        continue
                    name_node = dec.child_by_field_name("name")
                    val_node = dec.child_by_field_name("value")
                    if name_node and val_node and val_node.type in {"arrow_function", "function_expression"}:
                        register_fn(_node_text(name_node, src), val_node, parent_name=parent_name)
            elif child.type not in {"arrow_function", "function_expression"}:
                visit_nested(child, parent_name)

    def visit_top(node: tree_sitter.Node) -> None:
        if node.type in {"function_declaration", "generator_function_declaration"}:
            name_node = node.child_by_field_name("name")
            name = _node_text(name_node, src) if name_node else "default"
            register_fn(name, node)
            return
        if node.type in {"lexical_declaration", "variable_declaration"}:
            for dec in node.children:
                if dec.type != "variable_declarator":
                    continue
                name_node = dec.child_by_field_name("name")
                val_node = dec.child_by_field_name("value")
                if name_node and val_node and val_node.type in {"arrow_function", "function_expression"}:
                    register_fn(_node_text(name_node, src), val_node)
            return
        for child in node.children:
            visit_top(child)

    visit_top(root)
    return functions


def parse_file(file_path: Path, repo_root: Path) -> ParsedFile:
    """Parse a single JS/JSX/TS/TSX file using tree-sitter."""
    rel_path = file_path.relative_to(repo_root).as_posix()
    src = file_path.read_bytes()
    parser = _parser_for_ext(file_path.suffix.lower())
    tree = parser.parse(src)
    root = tree.root_node

    imports = _extract_imports(root, src)
    exports = _extract_exports(root, src)
    routes: list[RouteDef] = []
    file_route = _detect_nextjs_file_route(rel_path, exports)
    if file_route:
        routes.append(file_route)

    functions = _extract_functions(root, src, rel_path, routes)

    # Also scan top-level statements (outside named functions) for routes, handlers, or calls
    top_calls: list[FunctionCallRef] = []
    top_fetches: list[FetchCall] = []
    top_supa: list[SupabaseCall] = []
    top_auth: list[AuthCall] = []
    top_handlers: list[UIHandler] = []
    top_rendered: list[str] = []
    seen_top: set[int] = set()

    for child in root.children:
        if child.type in {"function_declaration", "generator_function_declaration"}:
            continue
        if child.type == "export_statement":
            decl = child.child_by_field_name("declaration")
            if decl and decl.type in {"function_declaration", "lexical_declaration", "variable_declaration"}:
                continue
        _walk_scope(
            child,
            src,
            rel_path,
            "<module>",
            top_calls,
            top_fetches,
            top_supa,
            top_auth,
            top_handlers,
            top_rendered,
            routes,
            seen_top,
        )

    return ParsedFile(
        file_path=rel_path,
        imports=imports,
        exports=exports,
        functions=functions,
        routes=routes,
        top_level_handlers=top_handlers,
        top_level_calls=top_calls,
        top_level_fetch_calls=top_fetches,
        top_level_supabase_calls=top_supa,
        top_level_auth_calls=top_auth,
    )


def _parse_html_file(file_path: Path, repo_root: Path) -> ParsedFile:
    """Extract <button> and <form> handlers from static HTML files."""
    import re

    rel_path = file_path.relative_to(repo_root).as_posix()
    text = file_path.read_text(encoding="utf-8", errors="ignore")
    handlers: list[UIHandler] = []
    btn_re = re.compile(r"<button\b([^>]*)>(.*?)</button>", re.IGNORECASE | re.DOTALL)
    onclick_re = re.compile(r"""onclick\s*=\s*["']([^"']+)["']""", re.IGNORECASE)
    id_re = re.compile(r"""id\s*=\s*["']([^"']+)["']""", re.IGNORECASE)

    for match in btn_re.finditer(text):
        attrs, inner = match.group(1), match.group(2)
        line_num = text[: match.start()].count("\n") + 1
        label = " ".join(re.sub(r"<[^>]+>", " ", inner).split())
        oc = onclick_re.search(attrs)
        el_id = id_re.search(attrs)
        if not label and el_id:
            label = el_id.group(1)
        if not label:
            continue
        expr = oc.group(1).strip() if oc else f"#{el_id.group(1)}" if el_id else label
        target = expr.split("(")[0].strip() if oc else None
        handlers.append(
            UIHandler(
                event_type="click",
                handler_expr=expr,
                target_name=target,
                ui_label=label,
                element_tag="button",
                component_name=rel_path,
                file_path=rel_path,
                line_number=line_num,
            )
        )

    return ParsedFile(
        file_path=rel_path,
        routes=[RouteDef(path="/", route_type="page", file_path=rel_path, line_number=1)]
        if file_path.name.lower() == "index.html"
        else [],
        top_level_handlers=handlers,
    )


def parse_repository(repo_dir: Path) -> dict[str, ParsedFile]:
    """Parse all JS/JSX/TS/TSX/HTML files in repo_dir without executing any code."""
    parsed: dict[str, ParsedFile] = {}
    for root, dirs, files in os.walk(repo_dir):
        dirs[:] = [d for d in dirs if d not in _SKIP_DIRS]
        for fname in sorted(files):
            fp = Path(root) / fname
            ext = fp.suffix.lower()
            if ext in _SUPPORTED_EXTS:
                pf = parse_file(fp, repo_dir)
                parsed[pf.file_path] = pf
            elif ext in {".html", ".htm"}:
                pf = _parse_html_file(fp, repo_dir)
                parsed[pf.file_path] = pf

    # Link HTML <button id="X"> handlers to JS addEventListener('#X' / getElementById('X')) handlers
    js_by_selector: dict[str, UIHandler] = {}
    for pf in parsed.values():
        if pf.file_path.endswith((".html", ".htm")):
            continue
        all_h = list(pf.top_level_handlers)
        for fn in pf.functions.values():
            all_h.extend(fn.jsx_handlers)
        for h in all_h:
            if h.handler_expr.startswith("#"):
                js_by_selector[h.handler_expr] = h

    if js_by_selector:
        for pf in parsed.values():
            if not pf.file_path.endswith((".html", ".htm")):
                continue
            for h in pf.top_level_handlers:
                matched = js_by_selector.get(h.handler_expr)
                if matched:
                    h.target_name = matched.target_name
                    h.is_inline = matched.is_inline
                    h.calls = list(matched.calls)
                    h.fetch_calls = list(matched.fetch_calls)
                    h.supabase_calls = list(matched.supabase_calls)
                    h.auth_calls = list(matched.auth_calls)
                    if matched.component_name and matched.component_name != "Module":
                        h.component_name = matched.component_name

    return parsed
