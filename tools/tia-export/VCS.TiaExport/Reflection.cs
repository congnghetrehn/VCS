// Reflection.cs -- late-bound Openness access helpers, inherited from
// the T-003 v5 prototype (PASS 10/10 on the real V21 rig 2026-12-11).
// The exporter never names a Siemens type at compile time: assemblies
// load at run time with Assembly.LoadFile, every member is resolved by
// name and logged with [BIND], and a missing REQUIRED member aborts
// with exit 2 naming the exact member -- that log line is the signal a
// binding assumption is wrong. Do NOT guess member names beyond the
// VERIFY-marked candidates already proven or explicitly listed in
// docs/plans/P5.6-plan.md/§5. C# 5 only (csc.exe net48, no SDK needed).

using System;
using System.Collections;
using System.Collections.Generic;
using System.Reflection;

namespace VCS.TiaExport
{
    internal static partial class Program
    {
        private sealed class AbortRunException : Exception
        {
            public AbortRunException(string message) : base(message) { }
        }

        private sealed class BootstrapException : Exception
        {
            public BootstrapException(string message) : base(message) { }
        }

        private static void Abort(string id, string detail)
        {
            throw new AbortRunException(id + " " + detail);
        }

        private static string DescribeException(Exception ex)
        {
            Exception inner = ex;
            while (inner is TargetInvocationException && inner.InnerException != null)
                inner = inner.InnerException;
            string s = inner.GetType().FullName + ": " + inner.Message;
            foreach (string prop in new[] { "RuntimeErrorCode", "ErrorCode" })
            {
                try
                {
                    PropertyInfo p = inner.GetType().GetProperty(prop);
                    if (p != null) s += " [" + prop + "=" + p.GetValue(inner, null) + "]";
                }
                catch { /* ignore: best effort only */ }
            }
            return s;
        }

        private static Type FindTypeBySimpleName(Assembly asm, string simpleName)
        {
            Type found = null;
            int matches = 0;
            Type[] types = null;
            try { types = asm.GetTypes(); }
            catch (ReflectionTypeLoadException ex) { types = ex.Types; }
            if (types == null) return null;
            foreach (Type t in types)
            {
                if (t == null) continue;
                if (t.Name == simpleName)
                {
                    matches++;
                    if (found == null) found = t;
                }
            }
            if (matches > 1)
                Warn("BIND", "type name '" + simpleName + "' is ambiguous in "
                    + asm.GetName().Name + " (" + matches + " matches); using "
                    + found.FullName + ".");
            return found;
        }

        private static Type FindTypeAcrossAssemblies(string simpleName)
        {
            foreach (Assembly asm in _assemblies)
            {
                Type t = FindTypeBySimpleName(asm, simpleName);
                if (t != null) return t;
            }
            return null;
        }

        private static Type FindTypeByFullName(string fullName)
        {
            foreach (Assembly asm in _assemblies)
            {
                Type t = null;
                try { t = asm.GetType(fullName); } catch { t = null; }
                if (t != null) return t;
            }
            return null;
        }

        private static void ListLoadedTypeNamesContaining(string substring)
        {
            var names = new List<string>();
            foreach (Assembly asm in _assemblies)
            {
                Type[] types = null;
                try { types = asm.GetTypes(); }
                catch (ReflectionTypeLoadException ex) { types = ex.Types; }
                if (types == null) continue;
                foreach (Type t in types)
                {
                    if (t == null) continue;
                    if (t.Name.Contains(substring)) names.Add(t.FullName);
                }
            }
            if (names.Count == 0)
                Log("BIND", "  (no loaded type name contains '" + substring + "')");
            else
                foreach (string n in names) Log("BIND", "  candidate: " + n);
        }

        private static MethodInfo TryStaticMethod(Type type, string name, params Type[] args)
        {
            if (type == null) return null;
            try { return type.GetMethod(name, args); } catch { return null; }
        }

        private static MethodInfo NeedStaticMethod(Type type, string name, params Type[] args)
        {
            MethodInfo m = TryStaticMethod(type, name, args);
            if (m == null)
                throw new BootstrapException("static method not found: "
                    + (type == null ? "?" : type.FullName) + "." + name
                    + "(" + JoinTypeNames(args) + ")");
            Log("BIND", DescribeMethod(m));
            return m;
        }

        private static MethodInfo TryMethod(Type type, string name, params Type[] args)
        {
            if (type == null) return null;
            try { return type.GetMethod(name, args); } catch { return null; }
        }

        private static PropertyInfo TryProperty(Type type, string name)
        {
            if (type == null) return null;
            try { return type.GetProperty(name); } catch { return null; }
        }

        private static bool TryGetPropertyValue(object obj, string name, out object value)
        {
            value = null;
            if (obj == null) return false;
            try
            {
                PropertyInfo p = obj.GetType().GetProperty(name);
                if (p == null) return false;
                value = p.GetValue(obj, null);
                return true;
            }
            catch { return false; }
        }

        private static object NeedPropertyValue(object obj, string name, string what)
        {
            object value;
            if (!TryGetPropertyValue(obj, name, out value))
                throw new BootstrapException("property not found or unreadable: "
                    + obj.GetType().FullName + "." + name + " (" + what + ")");
            return value;
        }

        private static string TryGetStringProperty(object obj, string name)
        {
            object value;
            if (!TryGetPropertyValue(obj, name, out value)) return null;
            return value as string;
        }

        // String-or-enum property (ProgrammingLanguage came back null in
        // v5 because only `as string` was tried -- O-002): accept a
        // string, else Convert.ToString unless that yields the type name.
        private static string TryGetStringOrEnumProperty(object obj, string name)
        {
            object value;
            if (!TryGetPropertyValue(obj, name, out value) || value == null) return null;
            string s = value as string;
            if (!string.IsNullOrEmpty(s)) return s;
            string conv = null;
            try { conv = Convert.ToString(value); } catch { conv = null; }
            if (!string.IsNullOrEmpty(conv) && conv != value.GetType().FullName)
                return conv;
            return null;
        }

        private static bool? TryReadBoolProperty(object obj, string name)
        {
            object value;
            if (!TryGetPropertyValue(obj, name, out value)) return null;
            if (value is bool) return (bool)value;
            return null;
        }

        private static object InvokeUnwrap(MethodInfo m, object target, params object[] args)
        {
            try { return m.Invoke(target, args); }
            catch (TargetInvocationException tie) { throw tie.InnerException ?? tie; }
        }

        private static string JoinTypeNames(Type[] types)
        {
            var names = new List<string>();
            foreach (Type t in types) names.Add(t == null ? "?" : t.Name);
            return string.Join(", ", names.ToArray());
        }

        private static string DescribeMethod(MethodInfo m)
        {
            ParameterInfo[] ps = m.GetParameters();
            var types = new Type[ps.Length];
            for (int i = 0; i < ps.Length; i++) types[i] = ps[i].ParameterType;
            return "method " + m.DeclaringType.FullName + "." + m.Name + "("
                + JoinTypeNames(types) + ") -> " + m.ReturnType.Name;
        }

        private static List<object> EnumerateObjects(object collection)
        {
            var list = new List<object>();
            if (collection == null) return list;
            if (collection is string) return list;
            IEnumerable enumerable = collection as IEnumerable;
            if (enumerable == null) return list;
            foreach (object element in enumerable)
            {
                if (element != null) list.Add(element);
            }
            return list;
        }

        // Invoke the generic GetService<T> late-bound (v5, proven):
        // IEngineeringServiceProvider interface first, then the type.
        private static string TryInvokeGetService(object item, Type serviceType,
            out object service)
        {
            service = null;
            Type itemType = item.GetType();
            MethodInfo genericDef = null;
            string foundMethods = "";
            Type providerIface = null;
            foreach (Type iface in itemType.GetInterfaces())
            {
                if (iface.Name == "IEngineeringServiceProvider") providerIface = iface;
            }
            if (providerIface != null)
            {
                Log("BIND", "IEngineeringServiceProvider interface: "
                    + providerIface.FullName + ".");
                genericDef = FindGenericGetService(providerIface, ref foundMethods);
            }
            else
            {
                Log("BIND", "item type " + itemType.FullName + " does not implement "
                    + "an interface named IEngineeringServiceProvider.");
            }
            if (genericDef == null)
                genericDef = FindGenericGetService(itemType, ref foundMethods);
            if (genericDef == null)
            {
                return "no generic GetService<T> method found on "
                    + itemType.FullName + " or its interfaces; methods named "
                    + "GetService found: "
                    + (foundMethods.Length == 0 ? "(none)" : foundMethods);
            }
            Log("BIND", "GetService generic method: " + DescribeMethod(genericDef) + ".");
            MethodInfo closed = null;
            try { closed = genericDef.MakeGenericMethod(serviceType); }
            catch (Exception ex)
            {
                return "MakeGenericMethod(" + serviceType.FullName + ") failed: "
                    + DescribeException(ex);
            }
            try
            {
                service = InvokeUnwrap(closed, item, new object[0]);
            }
            catch (Exception ex)
            {
                return "GetService<" + serviceType.FullName + "> threw: "
                    + DescribeException(ex);
            }
            if (service == null)
                return "GetService<" + serviceType.FullName + "> returned null";
            return null;
        }

        private static MethodInfo FindGenericGetService(Type type, ref string foundMethods)
        {
            MethodInfo genericDef = FindGenericGetServiceOnType(type, ref foundMethods);
            if (genericDef != null) return genericDef;
            if (type.IsInterface)
            {
                foreach (Type baseIface in type.GetInterfaces())
                {
                    genericDef = FindGenericGetServiceOnType(baseIface, ref foundMethods);
                    if (genericDef != null) return genericDef;
                }
            }
            return null;
        }

        private static MethodInfo FindGenericGetServiceOnType(Type type,
            ref string foundMethods)
        {
            MethodInfo[] methods = null;
            try { methods = type.GetMethods(); } catch { methods = null; }
            if (methods == null) return null;
            MethodInfo genericDef = null;
            foreach (MethodInfo m in methods)
            {
                if (m.Name != "GetService") continue;
                if (foundMethods.Length > 0) foundMethods += "; ";
                foundMethods += DescribeMethod(m);
                if (genericDef == null && m.IsGenericMethodDefinition
                    && m.GetGenericArguments().Length == 1)
                {
                    genericDef = m;
                }
            }
            return genericDef;
        }
    }
}
