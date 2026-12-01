#!/usr/bin/env python3
"""Kiểm junit.xml theo XSD JUnit cho G3 (bước 3 của plan, không phải test suite).

XSD: Windy Road JUnit Schema (Apache License 2.0) — file XSD chuẩn dùng phổ
biến cho JUnit XML của Apache Ant, tải từ
https://raw.githubusercontent.com/windyroad/JUnit-Schema/master/JUnit.xsd
và commit kèm ở scripts/fixtures/junit.xsd (giữ nguyên header bản quyền)
để lần kiểm sau chạy offline, tất định.

Validate bằng lxml (XMLSchema — kiểm XSD thật, không phải kiểm cấu trúc tay).
Chạy:
    python3 scripts/g3-validate-junit-xsd.py --xsd scripts/fixtures/junit.xsd --xml <junit.xml>
Exit 0 khi hợp lệ; exit 1 khi XSD lỗi hoặc XML vi phạm (in tối đa 10 lỗi).
"""
import argparse
import sys

from lxml import etree


def main() -> int:
    ap = argparse.ArgumentParser(description='Validate junit.xml theo XSD JUnit (lxml).')
    ap.add_argument('--xsd', required=True, help='đường dẫn file JUnit.xsd')
    ap.add_argument('--xml', required=True, help='đường dẫn file junit.xml cần kiểm')
    args = ap.parse_args()

    try:
        schema_doc = etree.parse(args.xsd)
    except (OSError, etree.XMLSyntaxError) as e:
        print(f'XSD lỗi: {e}')
        return 1
    try:
        schema = etree.XMLSchema(schema_doc)
    except etree.XMLSchemaParseError as e:
        print(f'XSD không parse được thành schema: {e}')
        return 1

    try:
        doc = etree.parse(args.xml)
    except (OSError, etree.XMLSyntaxError) as e:
        print(f'XML lỗi: {e}')
        return 1

    if schema.validate(doc):
        print(f'HỢP LỆ: {args.xml} khớp {args.xsd}')
        return 0
    errors = list(schema.error_log)[:10]
    print(f'KHÔNG HỢP LỆ: {args.xml} vi phạm {args.xsd} ({len(schema.error_log)} lỗi, hiện 10 đầu):')
    for err in errors:
        print(f'  dòng {err.line}: {err.message}')
    return 1


if __name__ == '__main__':
    sys.exit(main())
