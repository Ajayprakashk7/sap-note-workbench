# Rules

NW000 missing input · NW001 duplicate · NW002 prerequisite not exact version+system · NW003 conflict · NW004 superseded in plan · NW005 no component · NW006 SNOTE applicability unknown/incomplete metadata · NW007 irreversible · NW008 downtime · NW009 restart · NW010 TCI · NW011 cycle · NW012 no DEV · NW013 kernel below minimum · NW014 kernel unknown · NW015 component unknown · NW016 component below minimum · NW017 object collision · NW018 no test objects · NW019 obsolete version implemented (never pruned, disposition required) · NW023 locked objects (excluded from automatic candidates) · NW024 TCI package not ready (excluded from automatic candidates).

Automatic candidates for native SNOTE Batch Processing additionally require manual activity explicitly `none`, SNOTE applicability explicitly `applicable`, and prerequisites automatic or exact-version completed in DEV. Waves preserve topological order.
