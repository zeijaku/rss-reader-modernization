<?php

declare(strict_types=1);

/*
 * D18-A: small, deterministic excerpt of the public Hiroshima GTFS/GTFS-RT
 * sample supplied for development (2026-12-04 17:48:22 JST).
 * Static: selected source rows/columns only. RT: unchanged original header
 * and two TripUpdate entities plus one Alert entity. This is NOT a full feed
 * and must never be used as live information.
 * Source: Hiroshima bus GTFS open data, https://www.bus-kyo.or.jp/gtfs-open-data
 * Original files SHA-256:
 * current_data.zip ed876e360d6cb2d13d54a81289fe9c023f5eaa74294a1580a6ee619050f29d8d
 * trip_updates.bin ef7a93ab99ec7b3381997b3f873e417ee58eed615b5dc7ac74d78319053a5393
 * alerts.bin 338332286e6c06c958a047ca420bebd8875e8bed11c5d2177ec3b97c78874fc1
 */
return [
    'static'=>gtfs_zip_fixture([
        ['agency.txt',"agency_id,agency_name,agency_timezone\n9240001009470,広島電鉄,Asia/Tokyo\n"],
        ['routes.txt',"route_id,agency_id,route_short_name,route_long_name\n392768293,9240001009470,70H,あさひが丘線\n751400627,9240001009470,72K,上根・吉田線\n1738698604,9240001009470,34-C,吉浦天応線\n2254666276,9240001009470,15-7,阿品駅発着（阿品台線）\n"],
        ['trips.txt',"route_id,service_id,trip_id\n392768293,21_平日(共通),7e21d057-49d6-4152-8df3-63229128111c\n751400627,21_平日(共通),2fd8b4d9-e43c-44db-ae93-6302978b5910\n1738698604,31_平日(共通),0292ea18-a3ec-4a31-964c-6d0e26513aa5\n2254666276,17_平日(共通),3962aedb-f751-49b8-9613-52cd8f74602e\n"],
        ['feed_info.txt',"feed_start_date,feed_end_date,feed_version\n20261027,20270427,20261027\n"],
        ['calendar.txt',"service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\n17_平日(共通),1,1,1,1,1,0,0,20261027,20270427\n21_平日(共通),1,1,1,1,1,0,0,20261027,20270427\n31_平日(共通),1,1,1,1,1,0,0,20261027,20270427\n"],
    ]),
    'trip_updates'=>base64_decode('Cg0KAzEuMBAAGNb8ydgGErkCCiQzYTQwNTkwZi00MGU2LTQ4YjktYmMyOC1hYzA2MGVlMDBiOGMQABqOAgozCiQ3ZTIxZDA1Ny00OWQ2LTQxNTItOGRmMy02MzIyOTEyODExMWMgACoJMzkyNzY4MjkzEhMIJhoFCNgTGAAiBjY1NjAgMSgAEhoIJxoLCNgTEPz8ydgGGAAiBzUxMjQwIDkoABIZCCgaCwjYExCw/snYBhgAIgY2NDEwIDEoABIaCCkaCwjYExCo/8nYBhgAIgc1MTMyMCA0KAASGggqGgsI2BMQoIDK2AYYACIHNTEzMzAgMSgAEhsIKxoLCNgTEJiBytgGGAAiCDUwMDIwIDI3KAASGggsGgsI2BMQkILK2AYYACIHMjQ5NjAgNygAEhoILRILCNgTEMSDytgGGAAiBzUwMDMwIDQoABLhAQokZjU1NGFkNjYtYTRhNC00NjM0LWFhNWEtYzhkOWNhZTAzNDUyEAAatgEKMwokMmZkOGI0ZDktZTQzYy00NGRiLWFlOTMtNjMwMjk3OGI1OTEwIAAqCTc1MTQwMDYyNxITCFIaBQisERgAIgY2NTcwIDEoABIZCFMaCwisERD8/MnYBhgAIgY2NTYwIDEoABIaCFQaCwisERCw/snYBhgAIgc1MTI0MCA5KAASGQhVGgsIrBEQ5P/J2AYYACIGNjQxMCAxKAASGAhWEgsIrBEQkILK2AYYACIFMTAgNTAoAA==',true),
    'alerts'=>base64_decode('Cg0KAzEuMBAAGNb8ydgGEuUBCiQ1NDkzM2ZiYi0xNzUzLTQ0ODgtOGZjYi1lZTgxMmM5NTVkN2YQACq6AQoMCPCHxtgGEPCqy9gGKigiJgokMDI5MmVhMTgtYTNlYy00YTMxLTk2NGMtNmQwZTI2NTEzYWE1MAI4B1IgCh4KGOOBiuefpeOCieOBm++8iOW6g+mbu++8iRICamFaWgpYClLlkYnpp4Xjga7lt6XkuovjgavkvLTjgYTjgIHlkYnpp4XliY3jg5DjgrnlgZw455Wq44Gu44KK44Gw44GL44KJ55m66LuK44GX44G+44GZ44CCEgJqYQ==',true),
];
