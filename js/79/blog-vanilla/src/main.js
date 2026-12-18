
import './style.css'
const userArr = [];
const postArr = [];
const blogApp = document.querySelector('#blogApp');
const commentButton = document.querySelector('#commentButton');
const homeButton = document.querySelector('#homeButton');
const backButton = document.querySelector('#backButton');
let commentsVisible = false;
let curentUserId = 0;

(async function defaultLoader() {
  const response = await fetch('https://jsonplaceholder.typicode.com/users');
  const result = await response.json();
  result.forEach(p => {
    userArr.push(p);
    createUser(p);
  })
  console.log(userArr)
})();

function createUsers(users) {
  users.forEach(u => {
    createUser(u);
  })
}

homeButton.addEventListener('click', () => {
  blogApp.innerHTML = '';
  createUsers(userArr);
  homeButton.style.display = 'none';
  commentButton.textContent = 'Show Comments';
  commentsVisible = false;
  commentButton.style.display = 'none';
  backButton.style.display = 'none';
});

commentButton.addEventListener('click', () => {
  if (!commentsVisible) {
    commentButton.textContent = 'Hide Comments';
    commentsVisible = true;
    document.querySelectorAll('.commentDiv').forEach(cd => {
      cd.style.display = 'flex';
    })
  } else {
    commentButton.textContent = 'Show Comments';
    commentsVisible = false;
    document.querySelectorAll('.commentDiv').forEach(cd => {
      cd.style.display = 'none';
    })
  }
})

backButton.addEventListener('click', () => {
  blogApp.innerHTML = '';
  console.log(postArr);
  postArr[0].forEach(p => {
    createPost(p);
  })
  backButton.style.display = 'none';
  commentButton.textContent = 'Show Comments';
  commentsVisible = false;
  commentButton.style.display = 'none'
})

async function loadPosts(id) {
  postArr.length = 0;
  blogApp.innerHTML = '';
  try {
    const response = await fetch(`https://jsonplaceholder.typicode.com/posts?userId=${Number(id)}`);
    if (!response.ok) {
      const errorMessage = document.createElement('p');
      errorMessage.textContent = `${response.status} - Posts ${response.statusText}`;
      blogApp.appendChild(errorMessage);
    }
    const result = await response.json();
    console.log(result);
    postArr.push(result);
    result.forEach(p => {
      createPost(p);
    })
  }
  catch (e) { console.error(e) }
};

async function loadComments(id) {
  try {
    const response = await fetch(`https://jsonplaceholder.typicode.com/comments?postId=${Number(id)}`);
    if (!response.ok) {
      const errorMessage = document.createElement('p');
      errorMessage.textContent = `${response.status} - Comments ${response.statusText}`;
      blogApp.appendChild(errorMessage);
    }
    const result = await response.json();
    console.log(result);
    result.forEach(c => {
      createComment(c);
    }
    )
  } catch (e) { console.error(e) }
};

function createUser(user) {
  const userDiv = document.createElement('div');
  userDiv.className = 'profileDiv';
  const userDivI = document.createElement('div');
  userDivI.className = 'profileDivI';
  const id = Number(user.id);
  const profImg = document.createElement('img');
  profImg.className = 'profImg';
  profImg.src = `./images/${id}.png`;
  userDiv.appendChild(profImg);
  const name = document.createElement('h2');
  name.textContent = user.name;
  userDivI.appendChild(name);
  const email = document.createElement('span');
  email.textContent = user.email;
  userDivI.appendChild(email);
  const biz = document.createElement('span');
  biz.textContent = `Business info: ${user.company.name} : ${user.company.bs}. "${user.company.catchPhrase}"`;
  userDivI.appendChild(biz);
  userDiv.addEventListener('click', () => {
    loadPosts(id);
    homeButton.style.display = 'block';
    curentUserId = id;
  })
  userDiv.appendChild(userDivI);
  blogApp.appendChild(userDiv);
}

function createPost(post) {
  const postDiv = document.createElement('div');
  postDiv.className = 'postDiv';
  const inPostDiv = document.createElement('div');
  inPostDiv.className = 'postDivI';
  const id = Number(post.id);
  const title = document.createElement('h2');
  title.textContent = post.title;
  inPostDiv.appendChild(title);
  const body = document.createElement('p');
  body.textContent = post.body;
  inPostDiv.appendChild(body);
  postDiv.addEventListener('click', () => {
    createSinglePost(post);
    commentButton.style.display = 'block';
    backButton.style.display = 'block';
    loadComments(id);
  })
  postDiv.appendChild(inPostDiv);
  blogApp.appendChild(postDiv);
  // const obj = {
  //   id: id,
  //   title: title.innerText,
  //   body: body.innerText
  // }
  // return obj;
}

function createComment(comment) {
  const commentDiv = document.createElement('div');
  commentDiv.className = 'commentDiv';
  const name = document.createElement('h3');
  name.textContent = comment.name;
  commentDiv.appendChild(name);
  const email = document.createElement('span');
  email.textContent = comment.email;
  commentDiv.appendChild(email);
  const body = document.createElement('p');
  body.textContent = comment.body;
  commentDiv.appendChild(body);
  blogApp.appendChild(commentDiv);
}

function createSinglePost(post) {
  blogApp.innerHTML = '';
  const postDiv = document.createElement('div');
  postDiv.className = 'postDivS';
  const title = document.createElement('h2');
  title.textContent = post.title;
  postDiv.appendChild(title);
  const body = document.createElement('p');
  body.textContent = post.body;
  postDiv.appendChild(body);
  blogApp.appendChild(postDiv);
}
