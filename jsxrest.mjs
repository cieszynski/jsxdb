import JSxDB from "http://127.0.0.1:8081/jsxdb.mjs";
import JSxUtils from "http://127.0.0.1:8081/jsxutils.mjs";

const PATTERN = new URLPattern({
    pathname: "/jsxdb{/:dbname}?{/:storename}?{/:itemid}?{/:subpath}*",
});

const fetchHandler = async (event) => {
    const handler = async (request) => {
        const { url, method, headers } = request;

        if (!PATTERN.test(url)) {
            return fetch(request);
        }

        // must be as early as possible so that the
        // database transaction has not already expired
        const body = await request.json();

        const { dbname, storename, itemid, subpath } = PATTERN.exec(url)
            .pathname.groups;

        const response = {
            self: url,
            status: 405,
            headers: {
                "Content-Type": "application/json",
            },
        };

        try {
            // pathname: "/jsxdb"
            if (!dbname) {
                switch (method) {
                    case "GET":
                        response.databases = await JSxDB.databases();
                        response.status = 200;
                        break;
                }
            } else {
                const db = await JSxDB.open(dbname)
                    .catch((error) => error);

                if (db instanceof Error) {
                    throw db;
                }

                // pathname: "/jsxdb{/:dbname}"
                if (!storename) {
                    switch (method) {
                        case "GET":
                            Object.assign(response, {
                                name: db.name,
                                version: db.version,
                                stores: db.storenames,
                                status: 200,
                            });
                            break;
                    }
                    db.close();
                } else {
                    const [store] =
                        ["PUT", "POST", "PATCH", "DELETE"].includes(method)
                            ? await db.write(storename)
                                .catch((error) => error)
                            : await db.read(storename)
                                .catch((error) => error);

                    if (store instanceof Error) {
                        db.close();
                        throw store;
                    }

                    // pathname: "/jsxdb{/:dbname}?{/:storename}"
                    if (!itemid) {
                        switch (method) {
                            case "GET":
                                const queryobj = JSxUtils.parseSearchParams(
                                    url,
                                );

                                Object.assign(response, {
                                    name: store.name,
                                    keyPath: store.keyPath,
                                    indexNames: store.indexNames,
                                    count: await store.count(),
                                    status: 200,
                                    result: [],
                                });

                                if (queryobj.query.length) {
                                    response.result = await store.parse(
                                        queryobj,
                                    );
                                }
                                break;

                            case "PUT": {
                                body[store.keyPath] = JSxUtils.intOrString(body[store.keyPath])
                                const id = body[store.keyPath];
                                console.log(body)
                                body[store.keyPath] = await store.put(body);
                                response.result = body;
                                response.status = id === body[store.keyPath]
                                    ? 200
                                    : 201;
                                break;
                            }
                        }
                        db.close();
                    } else {
                        // if itemid is a number ...
                        const id = JSxUtils.intOrString(itemid);

                        const item = await store.get(id)
                            .catch((error) => error);

                        if (item instanceof Error) {
                            db.close();
                            throw item;
                        }

                        // pathname: "/jsxdb{/:dbname}?{/:storename}?{/:itemid}"
                        if (!subpath) {
                            switch (method) {
                                case "GET":
                                    Object.assign(response, {
                                        result: item,
                                        status: 200,
                                    });
                                    break;
                            }
                            db.close();
                        } else {
                            // pathname: "/jsxdb{/:dbname}?{/:storename}?{/:itemid}?{/:subpath}*"
                            switch (method) {
                                case "GET":
                                    response.result = subpath.split("/").reduce(
                                        (prev, curr) => {
                                            return prev[curr];
                                        },
                                        item,
                                    ) ?? null;
                                    response.status = response.result
                                        ? 200
                                        : 404;
                                    break;
                                case "PATCH":
                                    //TODO
                                    break;
                            }
                        }
                    }
                }
            }
        } catch (e /* { name, message } */) {
            console.error(e);
            response.status = 500;
            response.error = e; // { name, message };
        } finally {
            return new Response(JSON.stringify(response), {
                status: response.status,
                headers: response.headers,
            });
        }
    };

    event.respondWith(handler(event.request));
};

export default {
    fetchHandler,
};
