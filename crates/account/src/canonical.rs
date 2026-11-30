// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! An order-independent hash of a JSON document.

use serde_json::Value;
use sha2::{Digest, Sha256};

pub fn hash(value: &Value) -> [u8; 32] {
    Sha256::digest(bytes(value)).into()
}

/// The bytes the hash is of: equal exactly when the values are equal but
/// for order.
pub fn bytes(value: &Value) -> Vec<u8> {
    let mut bytes = Vec::new();
    write(value, &mut bytes);
    bytes
}

/// Writes JSON with object keys and array items in sorted order. Strings stay
/// escaped and every item ends in a comma, so different documents never
/// produce the same bytes.
fn write(value: &Value, out: &mut Vec<u8>) {
    match value {
        Value::Object(map) => {
            let mut entries: Vec<_> = map.iter().collect();
            entries.sort_unstable_by(|a, b| a.0.cmp(b.0));
            out.push(b'{');
            for (key, item) in entries {
                write_json(key, out);
                out.push(b':');
                write(item, out);
                out.push(b',');
            }
            out.push(b'}');
        }
        Value::Array(items) => {
            let mut parts: Vec<Vec<u8>> = items
                .iter()
                .map(|item| {
                    let mut part = Vec::new();
                    write(item, &mut part);
                    part
                })
                .collect();
            parts.sort_unstable();
            out.push(b'[');
            for part in parts {
                out.extend_from_slice(&part);
                out.push(b',');
            }
            out.push(b']');
        }
        scalar => write_json(scalar, out),
    }
}

/// As `to_string` writes it, straight into `out`: an export has tens of
/// thousands of keys and values.
fn write_json(value: &(impl serde::Serialize + ?Sized), out: &mut Vec<u8>) {
    serde_json::to_writer(out, value).expect("a string or a JSON value always writes to memory");
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn the_bytes_stay_as_saved_hashes_were_made_from() {
        let value = json!({
            "b": [3, "x\"y", null, true, 1.5, -2, { "k": "\u{7f}é\n\u{1}" }, [2, 1]],
            "a": { "z": 0.1, "é": "π", "": 18446744073709551615u64 }
        });
        assert_eq!(
            String::from_utf8(bytes(&value)).unwrap(),
            "{\"a\":{\"\":18446744073709551615,\"z\":0.1,\"é\":\"π\",},\"b\":[\"x\\\"y\",-2,1.5,3,[1,2,],null,true,{\"k\":\"\u{7f}é\\n\\u0001\",},],}"
        );
    }
}
