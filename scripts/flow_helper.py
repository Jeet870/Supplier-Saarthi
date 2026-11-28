# flow_helper.py   (pip install fastapi uvicorn pyautogui)
import time, pyautogui
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

pyautogui.PAUSE = 0
HOTKEY = ("ctrl", "win", "space")

def press_chord(keys, hold=0.25):
    for k in keys:
        pyautogui.keyDown(k); time.sleep(0.03)
    time.sleep(hold)                      # hold the chord so Flow sees a real press
    for k in reversed(keys):
        pyautogui.keyUp(k); time.sleep(0.03)

app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
st = {"on": False, "t": 0.0}


# Chrome asks for this when a page from another address (for example the Render link) talks to localhost.
@app.middleware("http")
async def allow_private_network(request, call_next):
    response = await call_next(request)
    response.headers["Access-Control-Allow-Private-Network"] = "true"
    return response


@app.get("/ping")
def ping():
    """The web app calls this to find out whether the helper is running."""
    return {"ok": True, "flow_on": st["on"]}


@app.post("/start")
def start():
    if not st["on"]:
        press_chord(HOTKEY); st.update(on=True, t=time.time())
    return st

@app.post("/stop")
def stop():
    if st["on"]:
        wait = 1.0 - (time.time() - st["t"])   # Flow cancels if pressed again within 0.5 s
        if wait > 0: time.sleep(wait)
        press_chord(HOTKEY); st["on"] = False
    return st