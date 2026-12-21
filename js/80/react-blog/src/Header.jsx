import { Outlet } from 'react-router';
export default function Header({ hButton, cButton }) {
    return (
        <>
            <header>
                <h1>
                    My Blog
                </h1>
                <div class="buttonDiv">
                    {hButton &&
                        <button className="homeButton" id="homeButton">
                            Back to Home
                        </button>
                    }
                    {cButton &&
                        <button className="commentButton" id="commentButton">
                            Show Comments
                        </button>
                    }
                </div>
            </header>
            <Outlet></Outlet>
        </>
    )
}
