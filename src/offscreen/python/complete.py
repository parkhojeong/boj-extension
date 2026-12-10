"""Code completion for Python, run inside Pyodide by python-complete-worker.js.

The program being edited is never executed. Its source is parsed (after papering over the
half-typed line) and followed statically: what a name was assigned, what a call returns,
what a container holds. What a type or module offers comes from the real thing: dir() of
the builtin type or of the standard-library module (only standard-library modules are
imported, since importing runs code).

    complete(code, line, col, prefix) -> JSON {"items": [{name, type, signature, overloads}], "more": bool}

line:col (1-based) is where the word being typed starts.
"""
import ast
import builtins
import collections
import importlib
import inspect
import io
import json
import keyword
import math
import re
import sys

MAX_ITEMS = 100
MAX_DEPTH = 6        # how far calls into the user's own functions are followed
MAX_REPAIRS = 40     # lines papered over before giving up on parsing the whole program
# Standard-library modules that do something visible when imported.
UNSAFE_MODULES = {'antigravity', 'this', 'idlelib', 'tkinter', 'turtle', 'turtledemo', 'webbrowser', 'pyodide', 'js'}
STDLIB = set(getattr(sys, 'stdlib_module_names', ())) - UNSAFE_MODULES


# ---------------------------------------------------------------- what is known of a value

class Inst:
    """An instance of the runtime class `cls`; elem/key/val/items: what it holds, if known."""

    def __init__(self, cls, elem=None, key=None, val=None, items=None):
        self.cls, self.elem, self.key, self.val, self.items = cls, elem, key, val, items


class Obj:
    """A real object reached by name: a module, a class, a function (sys, deque, heapq.heappush)."""

    def __init__(self, obj):
        self.obj = obj


class UserClass:
    def __init__(self, node):
        self.node = node


class UserInst:
    def __init__(self, node):
        self.node = node


class UserFunc:
    def __init__(self, node, env):
        self.node, self.env = node, env


def as_instance(value):
    """sys.stdin (an object reached by name) behaves as an instance of its type."""
    if isinstance(value, Obj) and not isinstance(value.obj, type) and not inspect.ismodule(value.obj) \
            and not callable(value.obj):
        return Inst(type(value.obj))
    return value


def element(value):
    """What iterating over the value gives."""
    value = as_instance(value)
    if not isinstance(value, Inst):
        return None
    if value.items:
        return value.items[0]
    if issubclass(value.cls, dict):
        return value.key
    if issubclass(value.cls, (str,)):
        return Inst(str)
    if issubclass(value.cls, range):
        return Inst(int)
    if issubclass(value.cls, io.IOBase):
        return Inst(str)
    if issubclass(value.cls, (bytes, bytearray)):
        return Inst(int)
    return value.elem


# Methods whose result is not the receiver's element: type -> {method: how}
STR_TO_STR = ('strip lstrip rstrip lower upper replace join format title capitalize zfill center ljust rjust swapcase '
              'casefold removeprefix removesuffix expandtabs translate').split()
STR_TO_INT = 'find rfind index rindex count'.split()


def method_result(receiver, name, args, env, depth):
    cls = receiver.cls
    if issubclass(cls, str):
        if name in STR_TO_STR:
            return Inst(str)
        if name in ('split', 'rsplit', 'splitlines'):
            return Inst(list, elem=Inst(str))
        if name in ('partition', 'rpartition'):
            return Inst(tuple, items=[Inst(str)] * 3)
        if name in STR_TO_INT:
            return Inst(int)
        if name == 'encode':
            return Inst(bytes)
        if name.startswith('is') or name in ('startswith', 'endswith'):
            return Inst(bool)
    if issubclass(cls, io.IOBase):
        if name in ('readline', 'read'):
            return Inst(str)
        if name == 'readlines':
            return Inst(list, elem=Inst(str))
    if issubclass(cls, dict):
        if name in ('get', 'pop', 'setdefault'):
            return receiver.val
        if name == 'keys':
            return Inst(list, elem=receiver.key)
        if name == 'values':
            return Inst(list, elem=receiver.val)
        if name == 'items':
            return Inst(list, elem=Inst(tuple, items=[receiver.key, receiver.val]))
        if name == 'popitem':
            return Inst(tuple, items=[receiver.key, receiver.val])
        if name == 'most_common':
            return Inst(list, elem=Inst(tuple, items=[receiver.key, Inst(int)]))
        if name == 'copy':
            return receiver
    if issubclass(cls, (list, set, frozenset, collections.deque, tuple)):
        if name in ('pop', 'popleft'):
            return element(receiver)
        if name in ('copy', 'union', 'intersection', 'difference', 'symmetric_difference'):
            return receiver
        if name in ('index', 'count'):
            return Inst(int)
    if issubclass(cls, int) and name in ('bit_length', 'bit_count'):
        return Inst(int)
    return None


FLOAT_FUNCTIONS = {getattr(math, n) for n in ('sqrt', 'sin', 'cos', 'tan', 'atan', 'atan2', 'log', 'log2', 'log10', 'exp',
                                               'hypot', 'pow', 'fabs', 'dist', 'radians', 'degrees')}
INT_FUNCTIONS = {len, ord, hash, id, math.gcd, math.factorial, math.comb, math.perm, math.isqrt, math.floor, math.ceil,
                 round, int.from_bytes} | ({math.lcm} if hasattr(math, 'lcm') else set())


def call_result(function, args, env, depth):
    """What calling `function` (a value) with the argument nodes gives."""
    arg = lambda i: infer(args[i], env, depth) if len(args) > i else None  # noqa: E731
    if isinstance(function, UserClass):
        return UserInst(function.node)
    if isinstance(function, UserFunc):
        return user_function_result(function, depth)
    if not isinstance(function, Obj):
        return None
    f = function.obj
    # A method taken off an object: input = sys.stdin.readline
    bound_to = getattr(f, '__self__', None)
    if bound_to is not None and not inspect.ismodule(bound_to) and not isinstance(f, type):
        return method_result(Inst(type(bound_to)), getattr(f, '__name__', ''), args, env, depth)
    try:
        hash(f)
    except TypeError:
        return None
    if f in (int, float, str, bool, bytes, complex):
        return Inst(f)
    if f in (list, set, frozenset, tuple, collections.deque, sorted, reversed, iter, filter) or f is collections.Counter:
        source = arg(1) if f is filter else arg(0)
        if f is collections.Counter:
            return Inst(f, key=element(source), val=Inst(int))
        cls = f if isinstance(f, type) and f not in (reversed, filter) else list
        return Inst(cls, elem=element(source))
    if f is dict:
        return Inst(dict)
    if f is collections.defaultdict:
        factory = arg(0)
        return Inst(f, val=call_result(factory, [], env, depth) if factory else None)
    if f is input:
        return Inst(str)
    if f in (chr, repr, ascii, bin, hex, oct, format):
        return Inst(str)
    if f in INT_FUNCTIONS:
        return Inst(int)
    if f in FLOAT_FUNCTIONS:
        return Inst(float)
    if f is range:
        return Inst(range)
    if f is open:
        return Inst(io.TextIOWrapper)
    if f is enumerate:
        return Inst(list, elem=Inst(tuple, items=[Inst(int), element(arg(0))]))
    if f is zip:
        return Inst(list, elem=Inst(tuple, items=[element(infer(a, env, depth)) for a in args]))
    if f is map:
        mapped = arg(0)
        return Inst(list, elem=call_result(mapped, [], env, depth) if mapped else None)
    if f in (min, max):
        first = arg(0)
        return (element(first) if len(args) == 1 else first)
    if f is sum:
        return element(arg(0)) or Inst(int)
    if f is abs:
        return arg(0)
    if f is next:
        return element(arg(0))
    if f in (divmod,):
        return Inst(tuple, items=[Inst(int), Inst(int)])
    heapq = sys.modules.get('heapq')
    if heapq and f in (heapq.heappop, getattr(heapq, 'heappushpop', None), getattr(heapq, 'heapreplace', None)):
        return element(arg(0))
    if isinstance(f, type):
        return Inst(f)
    return None


def user_function_result(function, depth):
    """What the first `return <expression>` of a function of the user's gives."""
    if depth >= MAX_DEPTH:
        return None
    env = function_env(function.node, function.env, depth + 1, until=None)
    for node in ast.walk(function.node):
        if isinstance(node, ast.Return) and node.value is not None:
            found = infer(node.value, env, depth + 1)
            if found is not None:
                return found
    return None


def infer(node, env, depth=0):
    """The value an expression gives, as far as it can be told without running anything."""
    if node is None or depth > MAX_DEPTH:
        return None
    if isinstance(node, ast.Constant):
        return None if node.value is None or node.value is Ellipsis else Inst(type(node.value))
    if isinstance(node, ast.JoinedStr):
        return Inst(str)
    if isinstance(node, (ast.List, ast.Set)):
        return Inst(list if isinstance(node, ast.List) else set, elem=infer(node.elts[0], env, depth) if node.elts else None)
    if isinstance(node, ast.Tuple):
        return Inst(tuple, items=[infer(e, env, depth) for e in node.elts])
    if isinstance(node, ast.Dict):
        known = [(k, v) for k, v in zip(node.keys, node.values) if k is not None]
        return Inst(dict, key=infer(known[0][0], env, depth) if known else None,
                    val=infer(known[0][1], env, depth) if known else None)
    if isinstance(node, (ast.ListComp, ast.SetComp, ast.GeneratorExp, ast.DictComp)):
        inner = dict(env)
        for generator in node.generators:
            bind(generator.target, element(infer(generator.iter, inner, depth)), inner)
        if isinstance(node, ast.DictComp):
            return Inst(dict, key=infer(node.key, inner, depth), val=infer(node.value, inner, depth))
        return Inst(set if isinstance(node, ast.SetComp) else list, elem=infer(node.elt, inner, depth))
    if isinstance(node, ast.Name):
        if node.id in env:
            return env[node.id]
        return Obj(getattr(builtins, node.id)) if hasattr(builtins, node.id) else None
    if isinstance(node, ast.Attribute):
        return attribute(infer(node.value, env, depth), node.attr, env, depth)
    if isinstance(node, ast.Call):
        if isinstance(node.func, ast.Attribute):
            receiver = as_instance(infer(node.func.value, env, depth))
            if isinstance(receiver, Inst):
                found = method_result(receiver, node.func.attr, node.args, env, depth)
                if found is not None:
                    return found
            if isinstance(receiver, UserInst):
                method = user_members(receiver.node, env, depth).get(node.func.attr)
                return call_result(method, node.args, env, depth) if method else None
        return call_result(infer(node.func, env, depth), node.args, env, depth)
    if isinstance(node, ast.Subscript):
        base = as_instance(infer(node.value, env, depth))
        if not isinstance(base, Inst):
            return None
        if isinstance(node.slice, ast.Slice):
            return base
        if base.items:
            index = node.slice.value if isinstance(node.slice, ast.Constant) else None
            return base.items[index] if isinstance(index, int) and -len(base.items) <= index < len(base.items) else base.items[0]
        if issubclass(base.cls, dict):
            return base.val
        return element(base)
    if isinstance(node, ast.BinOp):
        left, right = as_instance(infer(node.left, env, depth)), as_instance(infer(node.right, env, depth))
        for side in (left, right):
            if isinstance(side, Inst) and not issubclass(side.cls, (int, float)):
                return side  # "a" + b, [0] * n
        if isinstance(node.op, ast.Div):
            return Inst(float)
        for side in (left, right):
            if isinstance(side, Inst) and issubclass(side.cls, float):
                return side
        return left or right
    if isinstance(node, ast.UnaryOp):
        return Inst(bool) if isinstance(node.op, ast.Not) else infer(node.operand, env, depth)
    if isinstance(node, ast.Compare):
        return Inst(bool)
    if isinstance(node, ast.BoolOp):
        for value in node.values:
            found = infer(value, env, depth)
            if found is not None:
                return found
        return None
    if isinstance(node, ast.IfExp):
        return infer(node.body, env, depth) or infer(node.orelse, env, depth)
    if isinstance(node, ast.NamedExpr):
        return infer(node.value, env, depth)
    if isinstance(node, (ast.Await, ast.Starred)):
        return infer(node.value, env, depth)
    return None


def attribute(base, name, env, depth):
    """base.name (not called)."""
    if isinstance(base, Obj):
        try:
            return Obj(getattr(base.obj, name))
        except Exception:
            return None
    if isinstance(base, (UserInst, UserClass)):
        return user_members(base.node, env, depth).get(name)
    if isinstance(base, Inst):
        if issubclass(base.cls, complex) and name in ('real', 'imag'):
            return Inst(float)
        member = getattr(base.cls, name, None)
        return Obj(member) if member is not None and callable(member) else None
    return None


def user_members(class_node, env, depth):
    """name -> value for a class of the user's: methods, class variables, self.x = ... attributes."""
    members = {}
    if depth > MAX_DEPTH:
        return members
    for base in class_node.bases:
        parent = infer(base, env, depth + 1)
        if isinstance(parent, UserClass) and parent.node is not class_node:
            members.update(user_members(parent.node, env, depth + 1))
    for statement in class_node.body:
        if isinstance(statement, (ast.FunctionDef, ast.AsyncFunctionDef)):
            members[statement.name] = UserFunc(statement, env)
        elif isinstance(statement, ast.Assign):
            for target in statement.targets:
                if isinstance(target, ast.Name):
                    members[target.id] = infer(statement.value, env, depth + 1)
        elif isinstance(statement, ast.AnnAssign) and isinstance(statement.target, ast.Name):
            members[statement.target.id] = annotation(statement.annotation, env) or infer(statement.value, env, depth + 1)
    for method in class_node.body:
        if not isinstance(method, (ast.FunctionDef, ast.AsyncFunctionDef)) or not method.args.args:
            continue
        this = method.args.args[0].arg
        method_env = None
        for node in ast.walk(method):
            targets = node.targets if isinstance(node, ast.Assign) else [node.target] if isinstance(node, (ast.AnnAssign, ast.AugAssign)) else []
            for target in targets:
                if isinstance(target, ast.Attribute) and isinstance(target.value, ast.Name) and target.value.id == this:
                    if members.get(target.attr) is None:
                        method_env = method_env or parameters(method, dict(env), depth + 1, class_node)
                        members[target.attr] = infer(getattr(node, 'value', None), method_env, depth + 1)
    return members


def annotation(node, env):
    """The value a type annotation stands for: list[int], dict[str, int], Node, "Node"."""
    if node is None:
        return None
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        try:
            return annotation(ast.parse(node.value, mode='eval').body, env)
        except SyntaxError:
            return None
    if isinstance(node, ast.Subscript):
        outer = annotation(node.value, env)
        inner = node.slice.elts if isinstance(node.slice, ast.Tuple) else [node.slice]
        inner = [annotation(n, env) for n in inner]
        if isinstance(node.value, ast.Name) and node.value.id == 'Optional':
            return inner[0]
        if isinstance(outer, Inst):
            if issubclass(outer.cls, dict):
                return Inst(outer.cls, key=inner[0], val=inner[1] if len(inner) > 1 else None)
            if issubclass(outer.cls, tuple):
                return Inst(tuple, items=inner)
            return Inst(outer.cls, elem=inner[0])
        return outer
    typing_names = {'List': list, 'Dict': dict, 'Set': set, 'Tuple': tuple, 'Deque': collections.deque,
                    'DefaultDict': collections.defaultdict}
    if isinstance(node, ast.Name) and node.id in typing_names and node.id not in env:
        return Inst(typing_names[node.id])
    named = infer(node, env) if isinstance(node, (ast.Name, ast.Attribute)) else None
    if isinstance(named, Obj) and isinstance(named.obj, type):
        return Inst(named.obj)
    if isinstance(named, UserClass):
        return UserInst(named.node)
    return None


# ---------------------------------------------------------------- names in scope

def bind(target, value, env):
    """Assign value to a target (a name, or a tuple of targets to unpack into)."""
    if isinstance(target, ast.Name):
        env[target.id] = value
    elif isinstance(target, (ast.Tuple, ast.List)):
        value = as_instance(value)
        for i, part in enumerate(target.elts):
            if isinstance(part, ast.Starred):
                bind(part.value, Inst(list, elem=element(value)), env)
            elif isinstance(value, Inst) and value.items and i < len(value.items):
                bind(part, value.items[i], env)
            else:
                bind(part, element(value), env)


def safe_import(name):
    if name.split('.')[0] not in STDLIB:
        return None
    try:
        return importlib.import_module(name)
    except BaseException:
        return None


def run_statements(statements, env, depth, until):
    """Follow the statements (those starting at or before line `until`), recording what names hold."""
    for s in statements:
        if until is not None and s.lineno > until:
            # Functions and classes defined further down still exist by the time code runs.
            if isinstance(s, (ast.FunctionDef, ast.AsyncFunctionDef)):
                env.setdefault(s.name, UserFunc(s, env))
            elif isinstance(s, ast.ClassDef):
                env.setdefault(s.name, UserClass(s))
            continue
        if isinstance(s, ast.Import):
            for alias in s.names:
                module = safe_import(alias.name if alias.asname else alias.name.split('.')[0])
                env[alias.asname or alias.name.split('.')[0]] = Obj(module) if module else None
        elif isinstance(s, ast.ImportFrom):
            module = safe_import(s.module) if s.module and not s.level else None
            for alias in s.names:
                if alias.name == '*':
                    for name in dir(module) if module else ():
                        if not name.startswith('_'):
                            env[name] = Obj(getattr(module, name))
                else:
                    member = getattr(module, alias.name, None) if module else None
                    env[alias.asname or alias.name] = Obj(member) if member is not None else None
        elif isinstance(s, (ast.FunctionDef, ast.AsyncFunctionDef)):
            env[s.name] = UserFunc(s, env)
        elif isinstance(s, ast.ClassDef):
            env[s.name] = UserClass(s)
        elif isinstance(s, ast.Assign):
            value = infer(s.value, env, depth)
            for target in s.targets:
                bind(target, value, env)
        elif isinstance(s, ast.AnnAssign):
            bind(s.target, annotation(s.annotation, env) or infer(s.value, env, depth), env)
        elif isinstance(s, ast.AugAssign):
            if isinstance(s.target, ast.Name) and env.get(s.target.id) is None:
                env[s.target.id] = infer(s.value, env, depth)
        elif isinstance(s, (ast.For, ast.AsyncFor)):
            bind(s.target, element(infer(s.iter, env, depth)), env)
            run_statements(s.body + s.orelse, env, depth, until)
        elif isinstance(s, (ast.While, ast.If)):
            for node in ast.walk(s.test):
                if isinstance(node, ast.NamedExpr):
                    bind(node.target, infer(node.value, env, depth), env)
            run_statements(s.body + s.orelse, env, depth, until)
        elif isinstance(s, (ast.With, ast.AsyncWith)):
            for item in s.items:
                if item.optional_vars is not None:
                    bind(item.optional_vars, infer(item.context_expr, env, depth), env)
            run_statements(s.body, env, depth, until)
        elif isinstance(s, ast.Try) or s.__class__.__name__ == 'TryStar':
            for handler in s.handlers:
                if handler.name:
                    env[handler.name] = annotation(handler.type, env)
            run_statements(s.body + [h for handler in s.handlers for h in handler.body] + s.orelse + s.finalbody, env, depth, until)
        elif isinstance(s, ast.Global) or isinstance(s, ast.Nonlocal):
            pass
        elif isinstance(s, ast.Match) if hasattr(ast, 'Match') else False:
            for case in s.cases:
                run_statements(case.body, env, depth, until)


def parameters(function, env, depth, owner=None):
    """Bind a function's parameters: from annotations, defaults, and `self`."""
    args = function.args
    positional = args.posonlyargs + args.args
    defaults = [None] * (len(positional) - len(args.defaults)) + list(args.defaults)
    for i, (parameter, default) in enumerate(zip(positional, defaults)):
        value = annotation(parameter.annotation, env) or infer(default, env, depth)
        is_method = owner is not None and not any(
            isinstance(d, ast.Name) and d.id == 'staticmethod' for d in function.decorator_list)
        if i == 0 and is_method and value is None:
            value = UserInst(owner)
        env[parameter.arg] = value
    for parameter, default in zip(args.kwonlyargs, args.kw_defaults):
        env[parameter.arg] = annotation(parameter.annotation, env) or infer(default, env, depth)
    if args.vararg:
        env[args.vararg.arg] = Inst(tuple)
    if args.kwarg:
        env[args.kwarg.arg] = Inst(dict, key=Inst(str))
    return env


def function_env(function, outer, depth, until, owner=None):
    env = parameters(function, dict(outer), depth, owner)
    run_statements(function.body, env, depth, until)
    return env


def scope_at(tree, line):
    """name -> value for the names visible at `line`: module level, then each enclosing function."""
    env = {}
    run_statements(tree.body, env, 0, line)
    body, owner = tree.body, None
    while True:
        inside = next((s for s in body if isinstance(s, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))
                       and s.lineno <= line <= (s.end_lineno or s.lineno)), None)
        if inside is None:
            # A block (if / for / while / with / try) may hold the definition the cursor is in.
            inside = next((s for s in body if not isinstance(s, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))
                           and s.lineno <= line <= (getattr(s, 'end_lineno', None) or s.lineno)
                           and any(isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)) for n in ast.walk(s))), None)
            if inside is None:
                return env
            body = [n for n in ast.iter_child_nodes(inside) if isinstance(n, ast.stmt)]
            continue
        if isinstance(inside, ast.ClassDef):
            owner = inside
            for statement in inside.body:
                if isinstance(statement, ast.Assign) and statement.lineno <= line:
                    for target in statement.targets:
                        bind(target, infer(statement.value, env), env)
        else:
            env = function_env(inside, env, 0, line, owner)
            owner = None
        body = inside.body


# ---------------------------------------------------------------- parsing unfinished code

def parse_leniently(code, line):
    """Parse the program although the line being typed (and maybe more) is not valid yet:
    lines that do not parse are replaced by a placeholder until the rest does."""
    lines = code.split('\n')

    def blank(index):
        text = lines[index]
        indent = text[:len(text) - len(text.lstrip())]
        following = next((l for l in lines[index + 1:] if l.strip()), '')
        deeper = len(following) - len(following.lstrip()) > len(indent)
        replacement = indent + ('if 1:' if deeper else 'pass')
        if lines[index] == replacement:
            return False
        lines[index] = replacement
        return True

    if 0 < line <= len(lines):
        blank(line - 1)
    for _ in range(MAX_REPAIRS):
        try:
            return ast.parse('\n'.join(lines))
        except SyntaxError as error:
            at = min(max((error.lineno or 1) - 1, 0), len(lines) - 1)
            # Blank the line the parser tripped on, or failing that the nearest one above.
            while at >= 0 and not blank(at):
                at -= 1
            if at < 0:
                break
        except (ValueError, RecursionError, MemoryError):
            break
    try:
        return ast.parse('\n'.join(code.split('\n')[:max(line - 1, 0)]))
    except Exception:
        return ast.parse('')


def expression_before(text):
    """The source of the expression that ends at the end of `text` ("x = foo(a)[0].bar" -> "foo(a)[0].bar")."""
    i = len(text)
    while i > 0:
        ch = text[i - 1]
        if ch in ')]}':
            depth = 0
            while i > 0:
                c = text[i - 1]
                if c in '"\'':
                    start = text.rfind(c, 0, i - 1)
                    if start < 0:
                        return None
                    i = start
                    continue
                if c in ')]}':
                    depth += 1
                elif c in '([{':
                    depth -= 1
                    if depth == 0:
                        i -= 1
                        break
                i -= 1
            else:
                return None
        elif ch in '"\'':
            start = text.rfind(ch, 0, i - 1)
            if start < 0:
                return None
            i = start
            # a string prefix: f"..", r"..", b".."
            while i > 0 and text[i - 1].isalpha():
                i -= 1
            break
        elif ch.isalnum() or ch == '_' or ch == '.':
            i -= 1
        else:
            break
    return text[i:].strip() or None


# ---------------------------------------------------------------- answers

def signature_of(obj):
    """ "(sep=None, maxsplit=-1)" for a callable, '' otherwise."""
    if not callable(obj):
        return ''
    try:
        text = str(inspect.signature(obj))
    except Exception:
        doc = (getattr(obj, '__doc__', None) or '').strip().split('\n')[0]
        found = re.match(r'[\w.]*(\(.*\))', doc)
        text = found.group(1) if found else '()'
    text = re.sub(r'^\((?:self|cls|\$self|\$module|\$type)(?:, /)?(?:, )?', '(', text)
    text = re.sub(r', /\)$', ')', text).replace('(/)', '()')
    return text if len(text) <= 70 else text[:67] + '...'


def kind_of(obj):
    if inspect.ismodule(obj):
        return 'module'
    if isinstance(obj, type):
        return 'class'
    if callable(obj):
        return 'function'
    return type(obj).__name__


def describe(value):
    """A short label for what a name holds."""
    value = as_instance(value)
    if isinstance(value, Inst):
        inner = value.elem if not issubclass(value.cls, dict) else None
        if issubclass(value.cls, dict) and (value.key or value.val):
            return f'{value.cls.__name__}[{describe(value.key) or "?"}, {describe(value.val) or "?"}]'
        return f'{value.cls.__name__}[{describe(inner)}]' if inner is not None and describe(inner) else value.cls.__name__
    if isinstance(value, Obj):
        return kind_of(value.obj)
    if isinstance(value, UserInst):
        return value.node.name
    if isinstance(value, UserClass):
        return 'class'
    if isinstance(value, UserFunc):
        return 'function'
    return ''


def user_signature(function, drop_first=False):
    names = [a.arg for a in function.args.posonlyargs + function.args.args]
    if drop_first and names:
        names = names[1:]
    if function.args.vararg:
        names.append('*' + function.args.vararg.arg)
    names += [a.arg for a in function.args.kwonlyargs]
    if function.args.kwarg:
        names.append('**' + function.args.kwarg.arg)
    return f'({", ".join(names)})'


def members_of(value, env):
    """[(name, label, signature)] for what can follow "value."."""
    value = as_instance(value)
    found = []
    if isinstance(value, (UserInst, UserClass)):
        for name, member in user_members(value.node, env, 0).items():
            if name.startswith('_'):
                continue
            if isinstance(member, UserFunc):
                found.append((name, 'method', user_signature(member.node, drop_first=isinstance(value, UserInst))))
            else:
                found.append((name, describe(member), ''))
        return found
    target = value.cls if isinstance(value, Inst) else value.obj if isinstance(value, Obj) else None
    if target is None:
        return found
    for name in dir(target):
        if name.startswith('_'):
            continue
        try:
            member = getattr(target, name)
        except Exception:
            continue
        if isinstance(value, Inst):
            found.append((name, 'method' if callable(member) else '', signature_of(member)))
        else:
            found.append((name, kind_of(member), signature_of(member)))
    return found


def complete(code, line, col, prefix=''):
    try:
        return json.dumps(_complete(code, line, col, prefix))
    except BaseException:
        # Whatever this rough analysis trips over, the answer is just "no suggestions".
        return json.dumps({'items': [], 'more': False})


def _complete(code, line, col, prefix):
    lines = code.split('\n')
    current = lines[line - 1] if 0 < line <= len(lines) else ''
    before = current[:col - 1]
    found = []      # (name, label, signature, rank)

    importing = re.match(r'\s*(?:import|from)\s+([\w.]*)$', before) or re.match(r'\s*import\s+(?:[\w.]+\s*(?:as\s+\w+\s*)?,\s*)+([\w.]*)$', before)
    from_import = re.match(r'\s*from\s+([\w.]+)\s+import\s+(?:\(?\s*)(?:\w+\s*(?:as\s+\w+\s*)?,\s*)*$', before)
    if from_import:
        module = safe_import(from_import.group(1))
        found = [(name, label, signature, 0) for name, label, signature in (members_of(Obj(module), {}) if module else [])]
    elif importing:
        parent = importing.group(1).rstrip('.')
        if parent:
            module = safe_import(parent)
            found = [(n, l, s, 0) for n, l, s in (members_of(Obj(module), {}) if module else []) if l == 'module']
        else:
            found = [(name, 'module', '', 0) for name in sorted(STDLIB) if not name.startswith('_')]
    elif before.rstrip().endswith('.'):
        source = expression_before(before.rstrip()[:-1])
        if not source or re.fullmatch(r'\d[\d_]*', source):
            return {'items': [], 'more': False}
        try:
            expression = ast.parse(source, mode='eval').body
        except SyntaxError:
            return {'items': [], 'more': False}
        env = scope_at(parse_leniently(code, line), line)
        found = [(n, l, s, 0) for n, l, s in members_of(infer(expression, env), env)]
    else:
        if not prefix:
            return {'items': [], 'more': False}
        wanted = prefix.lower()
        env = scope_at(parse_leniently(code, line), line)
        for name, value in env.items():
            if name.lower().startswith(wanted):
                signature = user_signature(value.node) if isinstance(value, UserFunc) else \
                    signature_of(value.obj) if isinstance(value, Obj) else ''
                found.append((name, describe(value), signature, 0))
        for name in dir(builtins):
            if name.lower().startswith(wanted) and not name.startswith('_') and name not in env:
                obj = getattr(builtins, name)
                is_error = isinstance(obj, type) and issubclass(obj, BaseException)
                found.append((name, kind_of(obj), signature_of(obj), 2 if is_error else 1))
        for word in keyword.kwlist:
            if word.lower().startswith(wanted) and word not in env and not hasattr(builtins, word):
                found.append((word, '', '', 1))

    wanted = prefix.lower()
    found = [item for item in found if item[0].lower().startswith(wanted)]
    found.sort(key=lambda item: (not item[0].startswith(prefix), item[3], len(item[0]), item[0]))
    items = [{'name': name, 'type': label, 'signature': signature, 'overloads': 1} for name, label, signature, _ in found]
    return {'items': items[:MAX_ITEMS], 'more': len(items) > MAX_ITEMS}
