from fastapi.responses import JSONResponse
from logic.conclude_logic import conclude_request
from infra.database.database import NukeScriptsOutput, sqlite_db


def row_payload(row):
    # Turns one nukescript output row into a dict
    return {
        "id": str(row.id),
        "tag": row.tag,
        "content": row.content,
        "time": row.created_at.strftime("%Y/%m/%d - %H:%M") if row.created_at else "",
    }


async def list_output(request=None):
    # Returns all nukescript output rows
    rows = await sqlite_db.read(NukeScriptsOutput)
    rows_sorted = sorted(rows, key=lambda r: r.id or 0)
    content = [row_payload(row) for row in rows_sorted]
    return JSONResponse(content={"status": "success", "content": content})


async def fetch_ns_output(request=None):
    # Returns the final nukescript output response
    return await conclude_request(await list_output(request), type="ns_output")
